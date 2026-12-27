const path = require('node:path');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { WebSocketServer, WebSocket } = require('ws');
const {
  DEMO_MATCH,
  DEMO_SQUADS,
  buildLocalAnswer,
  isGroundedAskAnswer,
  isSupportedAsk,
  makeBall,
  matchIdFrom,
  moderationDecision,
  nextPredictionOver,
  presentMatch,
  publicUser,
  reconcileBatterState,
  scoreBalls,
  seedDemoBalls
} = require('./domain');
const { Ball, ChatMessage, Match, Prediction, User } = require('./models');

const frontendPath = path.resolve(__dirname, '..', 'frontend');
const providers = {
  gemini: {
    defaultModel: 'gemini-2.5-flash',
    endpoint: (model) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  },
  groq: {
    defaultModel: 'openai/gpt-oss-120b',
    endpoint: () => 'https://api.groq.com/openai/v1/chat/completions'
  },
  openrouter: {
    defaultModel: 'openai/gpt-4o-mini',
    endpoint: () => 'https://openrouter.ai/api/v1/chat/completions'
  }
};
const cricketNewsFeeds = [
  { name: 'ESPNcricinfo', url: 'https://www.espncricinfo.com/rss/content/story/feeds/0.xml' },
  { name: 'BBC Sport', url: 'https://feeds.bbci.co.uk/sport/cricket/rss.xml' },
  { name: 'The Guardian', url: 'https://www.theguardian.com/sport/cricket/rss' }
];
const cricketNewsCache = new Map();
const CRICKET_NEWS_CACHE_MS = 5 * 60 * 1000;
const chatWindows = new Map();
const matchLocks = new Map();
const socketsByMatch = new Map();
const AI_REQUEST_LIMIT = 30;
const AI_REQUEST_WINDOW_MS = 60_000;
const CHAT_LIMIT = 5;
const CHAT_WINDOW_MS = 10_000;
const SIMULATION_INTERVAL_MS = 2500;
const DEMO_BATTERS = ['Abhishek Sharma', 'Shubman Gill', 'Suryakumar Yadav', 'Tilak Varma'];
const DEMO_BOWLERS = ['Maheesh Theekshana', 'Matheesha Pathirana', 'Wanindu Hasaranga', 'Nuwan Thushara'];
let simulatorTimer;

const app = express();
function isAllowedFrontendOrigin(origin, requestHost) {
  if (!origin) return true;
  try {
    const requestOrigin = new URL(origin);
    if (requestOrigin.host.toLowerCase() === String(requestHost || '').toLowerCase()) return true;
    const configuredOrigins = (process.env.FRONTEND_ORIGIN || '')
      .split(',')
      .map((allowedOrigin) => {
        try {
          return new URL(allowedOrigin.trim()).origin;
        } catch {
          return '';
        }
      });
    return configuredOrigins.includes(requestOrigin.origin);
  } catch {
    return false;
  }
}

app.use((req, res, next) => {
  const origin = req.get('Origin');
  if (origin && !isAllowedFrontendOrigin(origin, req.get('host'))) {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }
  if (origin) {
    res.set('Access-Control-Allow-Origin', origin);
    res.vary('Origin');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
});
app.use(express.json({ limit: '32kb' }));

function getAiConfig() {
  const providerName = (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  const provider = providers[providerName];
  const apiKey = (process.env.AI_API_KEY || '').trim();
  return {
    providerName,
    provider,
    apiKey,
    model: (process.env.AI_MODEL || provider?.defaultModel || '').trim(),
    configured: Boolean(provider && apiKey)
  };
}

function aiRateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip;
  const current = chatWindows.get(`ai:${key}`);
  const window = current && current.expiresAt > now
    ? current
    : { count: 0, expiresAt: now + AI_REQUEST_WINDOW_MS };
  if (window.count >= AI_REQUEST_LIMIT) {
    res.set('Retry-After', String(Math.ceil((window.expiresAt - now) / 1000)));
    return res.status(429).json({ error: 'AI request limit reached. Try again shortly.' });
  }
  window.count += 1;
  chatWindows.set(`ai:${key}`, window);
  return next();
}

function extractProviderText(providerName, payload) {
  if (providerName === 'gemini') {
    return payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim() || '';
  }
  return payload?.choices?.[0]?.message?.content?.trim() || '';
}

function extractGroundingSources(payload) {
  const chunks = payload?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const seen = new Set();
  return chunks.flatMap((chunk) => {
    const source = chunk?.web;
    if (typeof source?.uri !== 'string' || !source.uri.startsWith('https://') || seen.has(source.uri)) return [];
    seen.add(source.uri);
    return [{ title: typeof source.title === 'string' ? source.title : '', uri: source.uri }];
  });
}

function decodeXml(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function xmlText(item, tagName) {
  const match = item.match(new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}\\s*>`, 'i'));
  if (!match) return '';
  return decodeXml(match[1]).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function indiaDate(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatIndiaTime(date) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit'
  }).format(date);
}

function parseCricketNewsFeed(xml, feed, targetDate) {
  const items = [];
  const seen = new Set();
  for (const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item\s*>/gi)) {
    const entry = match[1];
    const title = xmlText(entry, 'title');
    const description = xmlText(entry, 'description');
    const link = xmlText(entry, 'link');
    const published = new Date(xmlText(entry, 'pubDate'));
    if (!title || !Number.isFinite(published.getTime()) || indiaDate(published) !== targetDate) continue;
    let sourceUrl;
    try {
      sourceUrl = new URL(link);
      if (sourceUrl.protocol !== 'https:') continue;
    } catch {
      continue;
    }
    const dedupeKey = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    items.push({
      title: title.slice(0, 220),
      summary: (description || title).slice(0, 700),
      publishedAt: `${formatIndiaTime(published)} IST`,
      publishedAtTimestamp: published.getTime(),
      sourceName: feed.name,
      sourceUrl: sourceUrl.toString()
    });
  }
  return items;
}

async function fetchCricketNews(targetDate) {
  const cached = cricketNewsCache.get(targetDate);
  if (cached && cached.expiresAt > Date.now()) return cached.news;

  const responses = await Promise.allSettled(cricketNewsFeeds.map(async (feed) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(feed.url, {
        headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`${feed.name} feed returned HTTP ${response.status}.`);
      const xml = await response.text();
      if (xml.length > 2_000_000) throw new Error(`${feed.name} feed exceeded the size limit.`);
      return { feed, items: parseCricketNewsFeed(xml, feed, targetDate) };
    } finally {
      clearTimeout(timeout);
    }
  }));

  const availableFeeds = [];
  const items = [];
  for (const response of responses) {
    if (response.status !== 'fulfilled') {
      console.warn('Cricket news feed unavailable:', response.reason.message);
      continue;
    }
    availableFeeds.push(response.value.feed);
    items.push(...response.value.items);
  }
  const uniqueItems = [...new Map(items.map((item) => [
    item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),
    item
  ])).values()]
    .sort((a, b) => b.publishedAtTimestamp - a.publishedAtTimestamp)
    .slice(0, 20)
    .map(({ publishedAtTimestamp, ...item }, index) => {
      const category = /women|women's|wpl/i.test(item.title)
        ? 'Women'
        : /\bipl\b/i.test(item.title)
          ? 'IPL 2027'
          : /india|indian|mumbai|chennai|delhi/i.test(item.title)
            ? 'India'
            : 'World Cricket';
      return { rank: index + 1, category, readTime: '2 min', ...item, bullets: [] };
    });
  if (!availableFeeds.length) {
    const error = new Error('All cricket news feeds are unavailable.');
    error.status = 503;
    throw error;
  }
  const news = {
    items: uniqueItems,
    sources: availableFeeds.map((feed) => ({ title: feed.name, uri: feed.url }))
  };
  for (const [date, entry] of cricketNewsCache) {
    if (entry.expiresAt <= Date.now()) cricketNewsCache.delete(date);
  }
  if (cricketNewsCache.size >= 10) cricketNewsCache.delete(cricketNewsCache.keys().next().value);
  cricketNewsCache.set(targetDate, { news, expiresAt: Date.now() + CRICKET_NEWS_CACHE_MS });
  return news;
}

async function generateWithProvider(config, { prompt, system, jsonMode, useSearchGrounding }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  try {
    let response;
    if (config.providerName === 'gemini') {
      const body = { contents: [{ parts: [{ text: prompt }] }] };
      if (system) body.systemInstruction = { parts: [{ text: system }] };
      if (useSearchGrounding) body.tools = [{ google_search: {} }];
      if (jsonMode && !useSearchGrounding) body.generationConfig = { responseMimeType: 'application/json' };
      response = await fetch(config.provider.endpoint(config.model), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey },
        body: JSON.stringify(body),
        signal: controller.signal
      });
    } else {
      const messages = [];
      if (system) messages.push({ role: 'system', content: system });
      messages.push({ role: 'user', content: prompt });
      const body = { model: config.model, messages };
      // Keep GPT-OSS reasoning short so replies are quick and use less of the rate limit.
      if (config.providerName === 'groq' && config.model.startsWith('openai/gpt-oss')) body.reasoning_effort = 'low';
      if (jsonMode) body.response_format = { type: 'json_object' };
      response = await fetch(config.provider.endpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify(body),
        signal: controller.signal
      });
    }
    if (!response.ok) return { status: 502, error: `${config.providerName} request failed (HTTP ${response.status}).` };
    const payload = await response.json();
    const text = extractProviderText(config.providerName, payload);
    if (!text) return { status: 502, error: `${config.providerName} returned an empty response.` };
    const sources = config.providerName === 'gemini' && useSearchGrounding
      ? extractGroundingSources(payload)
      : [];
    return { status: 200, text, provider: config.providerName, model: config.model, sources };
  } catch (error) {
    if (error.name === 'AbortError') return { status: 504, error: 'AI provider request timed out.' };
    console.error('AI provider request failed:', error.message);
    return { status: 502, error: 'Could not reach the configured AI provider.' };
  } finally {
    clearTimeout(timeout);
  }
}

function databaseReady(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'MongoDB is unavailable. Configure MONGODB_URI and try again.' });
  }
  return next();
}

function jwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  return secret.length >= 32 ? secret : '';
}

async function requireAuth(req, res, next) {
  const secret = jwtSecret();
  if (!secret) return res.status(503).json({ error: 'Authentication is unavailable: JWT_SECRET is not configured.' });
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  try {
    const payload = jwt.verify(token, secret);
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'The authenticated user no longer exists.' });
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Administrator role required.' });
  return next();
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function publicBall(ballDoc) {
  const ball = typeof ballDoc.toObject === 'function' ? ballDoc.toObject() : { ...ballDoc };
  delete ball._id;
  delete ball.__v;
  return ball;
}

function ballEvent(ball) {
  const payload = publicBall(ball);
  return { ...payload, type: 'ball', ball: payload };
}

function publicPrediction(prediction) {
  return {
    id: String(prediction._id),
    matchId: prediction.matchId,
    userId: String(prediction.userId),
    userName: prediction.userName,
    innings: prediction.innings,
    over: prediction.over,
    bucket: prediction.bucket,
    status: prediction.status,
    actualRuns: prediction.actualRuns,
    points: prediction.points
  };
}

function publicMessage(message) {
  return {
    id: String(message._id),
    matchId: message.matchId,
    userId: String(message.userId),
    userName: message.userName,
    text: message.text,
    ts: message.ts
  };
}

async function getMatchAndBalls(matchId) {
  const match = await Match.findById(matchId);
  if (!match) return null;
  const balls = await Ball.find({ matchId, archived: { $ne: true } }).sort({ seq: 1 }).lean();
  return { match, balls };
}

function adminEmails() {
  return new Set((process.env.ADMIN_EMAILS || '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean));
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/ai/status', (req, res) => {
  const config = getAiConfig();
  const invalidProvider = !config.provider;
  res.json({
    configured: config.configured,
    mode: config.configured ? 'live' : 'simulated',
    provider: config.provider ? config.providerName : null,
    model: config.provider ? config.model : null,
    error: invalidProvider ? 'Unsupported AI_PROVIDER. Choose gemini, groq, or openrouter.' : null
  });
});

app.get('/api/news', asyncRoute(async (req, res) => {
  const targetDate = typeof req.query.date === 'string' ? req.query.date : indiaDate(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate) || !Number.isFinite(Date.parse(`${targetDate}T12:00:00Z`))) {
    return res.status(400).json({ error: 'date must use YYYY-MM-DD format.' });
  }
  const news = await fetchCricketNews(targetDate);
  return res.json({ ...news, date: targetDate, updatedAt: Date.now() });
}));

app.post('/api/ai/generate', aiRateLimit, asyncRoute(async (req, res) => {
  const { prompt, system = '', jsonMode = false, useSearchGrounding = false } = req.body || {};
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 20_000) {
    return res.status(400).json({ error: 'prompt must be a non-empty string of at most 20000 characters.' });
  }
  if (typeof system !== 'string' || system.length > 10_000) {
    return res.status(400).json({ error: 'system must be a string of at most 10000 characters.' });
  }
  if (typeof jsonMode !== 'boolean' || typeof useSearchGrounding !== 'boolean') {
    return res.status(400).json({ error: 'jsonMode and useSearchGrounding must be boolean values.' });
  }
  const config = getAiConfig();
  if (!config.configured) {
    return res.status(503).json({ error: 'AI provider is not configured. The application is using its simulated fallback.' });
  }
  const result = await generateWithProvider(config, { prompt, system, jsonMode, useSearchGrounding });
  return res.status(result.status).json(result);
}));

app.post('/api/auth/signup', databaseReady, asyncRoute(async (req, res) => {
  const { name, email, password } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 40) {
    return res.status(400).json({ error: 'name must be between 2 and 40 characters.' });
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 254) {
    return res.status(400).json({ error: 'A valid email address is required.' });
  }
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ error: 'password must be at least 8 characters and no more than 72 UTF-8 bytes.' });
  }
  if (!jwtSecret()) return res.status(503).json({ error: 'Authentication is unavailable: JWT_SECRET is not configured.' });
  const normalizedEmail = email.trim().toLowerCase();
  if (await User.exists({ email: normalizedEmail })) return res.status(409).json({ error: 'An account with this email already exists.' });
  const passwordHash = await bcrypt.hash(password, 12);
  const role = adminEmails().has(normalizedEmail) ? 'admin' : 'fan';
  let user;
  try {
    user = await User.create({ email: normalizedEmail, name: name.trim(), passwordHash, role });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'An account with this email already exists.' });
    throw error;
  }
  const token = jwt.sign({}, jwtSecret(), { subject: String(user._id), expiresIn: '7d' });
  return res.status(201).json({ token, user: publicUser(user) });
}));

app.post('/api/auth/login', databaseReady, asyncRoute(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'email and password are required.' });
  }
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }
  if (!jwtSecret()) return res.status(503).json({ error: 'Authentication is unavailable: JWT_SECRET is not configured.' });
  const token = jwt.sign({}, jwtSecret(), { subject: String(user._id), expiresIn: '7d' });
  return res.json({ token, user: publicUser(user) });
}));

app.get('/api/auth/me', databaseReady, requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

app.get('/api/matches', databaseReady, asyncRoute(async (req, res) => {
  const matches = await Match.find({ status: 'live' }).sort({ createdAt: 1 }).lean();
  const rows = await Promise.all(matches.map(async (match) => {
    const balls = await Ball.find({ matchId: match._id }).sort({ seq: 1 }).lean();
    return presentMatch(match, balls);
  }));
  return res.json({ matches: rows });
}));

app.get('/api/matches/:id/balls', databaseReady, asyncRoute(async (req, res) => {
  const since = req.query.since === undefined ? 0 : Number(req.query.since);
  if (!Number.isSafeInteger(since) || since < 0) return res.status(400).json({ error: 'since must be a non-negative sequence number.' });
  if (!(await Match.exists({ _id: req.params.id }))) return res.status(404).json({ error: 'Match not found.' });
  const balls = await Ball.find({ matchId: req.params.id, seq: { $gt: since }, ...(since ? {} : { archived: { $ne: true } }) }).sort({ seq: 1 }).lean();
  return res.json({ balls: balls.map(publicBall) });
}));

app.get('/api/matches/:id/chat', databaseReady, asyncRoute(async (req, res) => {
  if (!(await Match.exists({ _id: req.params.id }))) return res.status(404).json({ error: 'Match not found.' });
  const messages = await ChatMessage.find({ matchId: req.params.id }).sort({ ts: -1 }).limit(200).lean();
  return res.json({ messages: messages.reverse().map(publicMessage) });
}));

app.get('/api/matches/:id/predictions', databaseReady, requireAuth, asyncRoute(async (req, res) => {
  if (!(await Match.exists({ _id: req.params.id }))) return res.status(404).json({ error: 'Match not found.' });
  const predictions = await Prediction.find({ matchId: req.params.id, userId: req.user._id }).sort({ createdAt: -1 }).limit(100).lean();
  return res.json({ predictions: predictions.map(publicPrediction) });
}));

app.post('/api/matches/:id/predictions', databaseReady, requireAuth, asyncRoute(async (req, res) => {
  const { innings, over, bucket } = req.body || {};
  if (!Number.isSafeInteger(innings) || innings < 1 || !Number.isSafeInteger(over) || over < 1) {
    return res.status(400).json({ error: 'innings and over must be positive integers (over is one-based).' });
  }
  if (!['0-5', '6-10', '11+'].includes(bucket)) return res.status(400).json({ error: 'bucket must be 0-5, 6-10, or 11+.' });
  return serializeMatch(req.params.id, async () => {
    const match = await Match.findById(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });
    if (match.status !== 'live' || innings !== match.innings) return res.status(409).json({ error: 'Predictions are locked for this innings.' });
    if (over > match.maxOvers) return res.status(400).json({ error: `over cannot be greater than this match's ${match.maxOvers}-over limit.` });
    const balls = await Ball.find({ matchId: match._id, innings }).sort({ seq: 1 }).lean();
    if (over !== nextPredictionOver(balls, innings)) {
      return res.status(409).json({ error: 'Prediction is locked for that over; choose the next over that has not started.' });
    }
    try {
      const prediction = await Prediction.create({
        matchId: matchIdFrom(match),
        userId: req.user._id,
        userName: req.user.name,
        innings,
        over,
        bucket,
        status: 'pending'
      });
      return res.status(201).json({ prediction: publicPrediction(prediction) });
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ error: 'A prediction is already locked for this innings and over.' });
      throw error;
    }
  });
}));

app.get('/api/leaderboard', databaseReady, asyncRoute(async (req, res) => {
  const users = await User.find({ role: 'fan' }).sort({ points: -1, exactHits: -1, name: 1 }).limit(100).lean();
  return res.json({
    leaderboard: users.map((user, index) => ({
      rank: index + 1,
      userId: String(user._id),
      name: user.name,
      points: user.points || 0,
      exactHits: user.exactHits || 0,
      closeHits: user.closeHits || 0,
      streak: user.streak || 0
    }))
  });
}));

app.get('/api/matches/:id/leaderboard', databaseReady, asyncRoute(async (req, res) => {
  if (!(await Match.exists({ _id: req.params.id }))) return res.status(404).json({ error: 'Match not found.' });
  const users = await User.find({ role: 'fan' }).sort({ points: -1, exactHits: -1, name: 1 }).limit(100).lean();
  return res.json({
    leaderboard: users.map((user, index) => ({
      rank: index + 1,
      userId: String(user._id),
      name: user.name,
      points: user.points || 0,
      exactHits: user.exactHits || 0,
      closeHits: user.closeHits || 0,
      streak: user.streak || 0
    }))
  });
}));

function hasUnsafeContent(text) {
  return /\b(kill yourself|go die|racial slur)\b/i.test(text);
}

async function moderateChat(text) {
  if (hasUnsafeContent(text)) return { allowed: false, reason: 'Message violates chat safety rules.' };
  const config = getAiConfig();
  const fallbackMode = (process.env.AI_CHAT_MODERATION_FALLBACK || 'strict').trim().toLowerCase();
  if (fallbackMode === 'local') return { allowed: true, mode: 'local' };
  if (!config.configured) return { allowed: true, mode: 'local' };
  const result = await generateWithProvider(config, {
    prompt: JSON.stringify({ message: text }),
    system: 'Moderate the user message for targeted harassment, threats, hate, sexual exploitation, or self-harm encouragement. Return only JSON: {"allowed":true} or {"allowed":false,"reason":"short reason"}. Ordinary sports banter is allowed.',
    jsonMode: true,
    useSearchGrounding: false
  });
  const decision = moderationDecision(true, result, fallbackMode);
  if (decision.mode === 'local-fallback') {
    console.warn('AI chat moderation unavailable; using configured local moderation fallback.');
    return decision;
  }
  return decision.allowed ? { ...decision, mode: 'ai' } : decision;
}

app.post('/api/matches/:id/chat', databaseReady, requireAuth, asyncRoute(async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 500) return res.status(400).json({ error: 'text must contain between 1 and 500 characters.' });
  if (!(await Match.exists({ _id: req.params.id }))) return res.status(404).json({ error: 'Match not found.' });
  const key = String(req.user._id);
  const now = Date.now();
  const recent = (chatWindows.get(`chat:${key}`) || []).filter((ts) => now - ts < CHAT_WINDOW_MS);
  if (recent.length >= CHAT_LIMIT) {
    res.set('Retry-After', String(Math.max(1, Math.ceil((CHAT_WINDOW_MS - (now - recent[0])) / 1000))));
    return res.status(429).json({ error: 'Chat limit reached: maximum 5 messages in 10 seconds.' });
  }
  chatWindows.set(`chat:${key}`, [...recent, now]);
  const moderation = await moderateChat(text);
  if (!moderation.allowed) return res.status(moderation.status || 422).json({ error: moderation.reason });
  const created = await ChatMessage.create({
    matchId: req.params.id,
    userId: req.user._id,
    userName: req.user.name,
    text,
    ts: now
  });
  const message = publicMessage(created);
  broadcast(req.params.id, { type: 'chat', message });
  return res.status(201).json({ message, moderationMode: moderation.mode });
}));

app.post('/api/matches/:id/ask', databaseReady, asyncRoute(async (req, res) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question || question.length > 1000) return res.status(400).json({ error: 'question must contain between 1 and 1000 characters.' });
  const data = await getMatchAndBalls(req.params.id);
  if (!data) return res.status(404).json({ error: 'Match not found.' });
  const direct = answerAboutPlayer(question, data.match, data.balls) || (isSupportedAsk(question) ? null : REFUSAL);
  if (direct) return res.json({ answer: direct });
  const match = presentMatch(data.match, data.balls);
  const storedFacts = {
    match,
    inningsSummaries: data.match.inningsSummaries || [],
    balls: data.balls.map(publicBall)
  };
  const deterministicAnswer = buildLocalAnswer(question, data.match, data.balls);
  const config = getAiConfig();
  if (!config.configured) return res.json({ answer: deterministicAnswer });
  const result = await generateWithProvider(config, {
    // Send a compact view: the full ball history exceeds provider token limits.
    prompt: JSON.stringify({
      question,
      verifiedAnswer: deterministicAnswer,
      match: { ...match, squads: undefined },
      inningsSummaries: storedFacts.inningsSummaries,
      recentBalls: storedFacts.balls.slice(-12).map(({ overLabel, batter, bowler, outcome }) => ({ overLabel, batter, bowler, outcome }))
    }),
    system: 'You answer cricket match questions. verifiedAnswer was computed from the full match record: restate it in one or two short plain-text sentences, using no numbers or names beyond it. Do not use outside knowledge.',
    jsonMode: false,
    useSearchGrounding: false
  });
  if (result.status !== 200) return res.json({ answer: deterministicAnswer });
  if (!isGroundedAskAnswer(result.text, storedFacts, deterministicAnswer)) return res.json({ answer: deterministicAnswer });
  return res.json({ answer: result.text.trim() });
}));

const REFUSAL = 'I cannot answer that from the recorded match data.';
function answerAboutPlayer(question, match, balls) {
  const q = question.toLowerCase();
  const squads = Object.values(DEMO_SQUADS);
  const names = [...new Set(squads.flatMap((s) => [...s.batters, ...s.bowlers]))];
  const found = names.filter((n) => q.includes(n.toLowerCase()));
  const hits = found.length ? found : names.filter((n) => n.toLowerCase().split(' ').some((part) => new RegExp(`\\b${part}\\b`).test(q)));
  if (hits.length > 1) return `Please give the full name: ${hits.join(' or ')}.`;
  if (!hits.length) {
    const who = question.match(/\b(?:has|did|does|is|of|by)\s+([A-Z][a-z]+)/);
    return who && !['India', 'Sri', 'The'].includes(who[1]) ? REFUSAL : null;
  }
  const name = hits[0];
  if (/\b(age|born|career|average|salary|captain)\b/.test(q)) return REFUSAL;
  const faced = balls.filter((b) => b.batter === name);
  const bowled = balls.filter((b) => b.bowler === name);
  if (/wicket|bowl|econom|conceded/.test(q) && bowled.length) {
    return `${name} has ${bowled.filter((b) => b.isWicket).length} wicket(s) for ${bowled.reduce((t, b) => t + b.totalRuns, 0)} runs from ${bowled.filter((b) => b.isLegal).length} balls.`;
  }
  if (!faced.length) return `${name} has no recorded deliveries for that in this match.`;
  const runs = faced.reduce((t, b) => t + b.batRuns, 0);
  const legal = faced.filter((b) => b.isLegal || b.batRuns).length;
  return `${name} has ${runs} runs from ${legal} balls (${faced.filter((b) => b.batRuns === 4).length} fours, ${faced.filter((b) => b.batRuns === 6).length} sixes, strike rate ${legal ? (runs * 100 / legal).toFixed(1) : '0.0'}).`;
}

let redisPub = null;
function broadcast(matchId, message) {
  if (redisPub) redisPub.publish('krikbuzz', JSON.stringify({ matchId, message })).catch(() => deliverLocal(matchId, message));
  else deliverLocal(matchId, message);
}

async function connectRedis() {
  if (!process.env.REDIS_URL) return;
  const { createClient } = require('redis');
  const pub = createClient({ url: process.env.REDIS_URL });
  const sub = pub.duplicate();
  for (const client of [pub, sub]) client.on('error', (error) => console.error('Redis:', error.message));
  await Promise.all([pub.connect(), sub.connect()]);
  await sub.subscribe('krikbuzz', (raw) => { const { matchId, message } = JSON.parse(raw); deliverLocal(matchId, message); });
  redisPub = pub;
}

function deliverLocal(matchId, message) {
  const sockets = socketsByMatch.get(matchId);
  if (!sockets) return;
  for (const socket of sockets) {
    if (socket.readyState !== WebSocket.OPEN) continue;
    if (socket.replaying) {
      socket.pending.push(message);
      continue;
    }
    if (message.type === 'ball') {
      if (message.seq <= socket.lastSent) continue;
      socket.lastSent = message.seq;
    }
    socket.send(JSON.stringify(message));
  }
}

async function scoreCompletedOver(match, ball) {
  const over = ball.overNumber + 1;
  const balls = await Ball.find({ matchId: match._id, innings: ball.innings, overNumber: ball.overNumber, archived: { $ne: true } }).lean();
  const actualRuns = balls.reduce((total, item) => total + item.totalRuns, 0);
  const actualBucket = actualRuns <= 5 ? '0-5' : actualRuns <= 10 ? '6-10' : '11+';
  const bucketOrder = ['0-5', '6-10', '11+'];
  const predictions = await Prediction.find({ matchId: match._id, innings: ball.innings, over, status: 'pending' });
  const scored = [];
  for (const prediction of predictions) {
    const diff = Math.abs(bucketOrder.indexOf(prediction.bucket) - bucketOrder.indexOf(actualBucket));
    const points = diff === 0 ? 10 : diff === 1 ? 3 : 0;
    const claimed = await Prediction.findOneAndUpdate(
      { _id: prediction._id, status: 'pending' },
      { $set: { status: 'scored', actualRuns, points } },
      { returnDocument: 'after' }
    );
    if (!claimed) continue;
    if (points === 10) {
      await User.updateOne({ _id: prediction.userId }, { $inc: { points, exactHits: 1, streak: 1 } });
    } else if (points === 3) {
      await User.updateOne({ _id: prediction.userId }, { $inc: { points, closeHits: 1 }, $set: { streak: 0 } });
    } else {
      await User.updateOne({ _id: prediction.userId }, { $set: { streak: 0 } });
    }
    scored.push({
      predictionId: String(prediction._id),
      userId: String(prediction.userId),
      pointsAwarded: points,
      actualRuns
    });
  }
  broadcast(match._id, {
    type: 'prediction:score',
    event: 'leaderboard:update',
    matchId: match._id,
    innings: ball.innings,
    over,
    actualRuns,
    scoredCount: scored.length,
    predictions: scored
  });
}

async function completeInnings(match, balls, score) {
  const summary = {
    innings: match.innings,
    team: match.battingTeam,
    runs: score.runs,
    wickets: score.wickets,
    overs: score.overs,
    completedAt: Date.now()
  };
  if (match.innings % 2 === 1) {
    match.innings += 1;
    match.target = score.runs + 1;
    match.battingTeam = match.teams[1];
    match.bowlingTeam = match.teams[0];
    match.syncedOverLimit = 0;
    match.inningsSummaries.push(summary);
  } else {
    match.innings += 1;
    match.target = null;
    match.battingTeam = match.teams[0];
    match.bowlingTeam = match.teams[1];
    match.syncedOverLimit = 0;
    match.inningsSummaries.push(summary);
  }
  await match.save();
  broadcast(match._id, { type: 'match', event: 'match:update', matchId: match._id, match: presentMatch(match, balls) });
}

// Loop forever: archive the finished game. lastSeq is never reset, so seq keeps increasing.
async function restartDemo(match) {
  await Ball.deleteMany({ matchId: match._id, archived: true });
  await Ball.updateMany({ matchId: match._id }, { $set: { archived: true } });
  await Prediction.deleteMany({ matchId: match._id });
  match.set({ innings: 1, battingTeam: match.teams[0], bowlingTeam: match.teams[1], target: null, syncedOverLimit: 0, freeHit: false, inningsSummaries: [] });
  await match.save();
}

async function summariseInnings(matchId, innings, balls, score) {
  const best = (key, value) => {
    const totals = {};
    for (const ball of balls) totals[ball[key]] = (totals[ball[key]] || 0) + value(ball);
    return Object.entries(totals).sort((a, b) => b[1] - a[1])[0];
  };
  const [batter, runs] = best('batter', (b) => b.batRuns);
  const [bowler, wickets] = best('bowler', (b) => (b.isWicket ? 1 : 0));
  const highlights = [`Total ${score.runs}/${score.wickets} in ${score.overs} overs`, `${batter} top scored with ${runs}`, `${bowler} took ${wickets} wicket(s)`];
  let text = highlights.join('. ') + '.';
  const config = getAiConfig();
  if (config.configured) {
    const result = await generateWithProvider(config, { prompt: JSON.stringify(highlights), system: 'Summarise this cricket innings in two sentences using only these three highlights.' });
    if (result.status === 200) text = result.text.slice(0, 500);
  }
  await Match.updateOne({ _id: matchId, 'inningsSummaries.innings': innings }, { $set: { 'inningsSummaries.$.highlights': highlights, 'inningsSummaries.$.text': text } });
  broadcast(matchId, { type: 'summary', matchId, innings, highlights, text });
}

let commentaryPausedUntil = 0;
async function generateCommentary(matchId, seq, ball) {
  const config = getAiConfig();
  // Every ball gets a line. The template line is already live; AI replaces it without blocking the feed.
  if (!config.configured || Date.now() < commentaryPausedUntil || (!redisPub && !socketsByMatch.has(matchId))) return;
  // A separate model keeps commentary from using up the quota that moderation needs.
  if (config.providerName === 'groq') config.model = process.env.AI_COMMENTARY_MODEL || 'openai/gpt-oss-20b';
  const result = await generateWithProvider(config, {
    prompt: JSON.stringify({ over: ball.overLabel, batter: ball.batter, bowler: ball.bowler, outcome: ball.outcome, runs: ball.totalRuns, wicket: ball.isWicket }),
    system: 'Write one concise, factual cricket broadcast sentence based only on the supplied ball fields. Do not invent events.',
    jsonMode: false,
    useSearchGrounding: false
  });
  if (result.status !== 200) { commentaryPausedUntil = Date.now() + 30000; return; }
  const commentary = result.text.slice(0, 500);
  await Ball.updateOne({ matchId, seq }, { $set: { commentary } });
  broadcast(matchId, { type: 'commentary', matchId, seq, commentary });
}

async function serializeMatch(matchId, action) {
  const previous = matchLocks.get(matchId) || Promise.resolve();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const current = previous.then(() => gate);
  matchLocks.set(matchId, current);
  await previous;
  try {
    return await action();
  } finally {
    release();
    if (matchLocks.get(matchId) === current) matchLocks.delete(matchId);
  }
}

async function simulateMatch(matchId, forceOutcome = 'random') {
  return serializeMatch(matchId, async () => {
    const match = await Match.findById(matchId);
    if (!match || match.status !== 'live') {
      const error = new Error('Match is not live.');
      error.status = 404;
      throw error;
    }
    if (match.innings > 2) await restartDemo(match);
    const previousBalls = await Ball.find({ matchId, archived: { $ne: true } }).sort({ seq: 1 }).lean();
    const ball = makeBall({ match, balls: previousBalls, forceOutcome });
    const sequence = await Match.findOneAndUpdate(
      { _id: matchId },
      { $inc: { lastSeq: 1 }, $set: { freeHit: match.freeHit } },
      { returnDocument: 'after' }
    );
    ball.seq = sequence.lastSeq;
    await Ball.create(ball);
    match.lastSeq = sequence.lastSeq;

    const currentInningsBalls = [...previousBalls, ball].filter((item) => item.innings === match.innings);
    const stats = scoreBalls(currentInningsBalls, match.innings);
    if (ball.isOverComplete) match.syncedOverLimit = ball.overNumber + 1;
    await Match.updateOne({ _id: matchId }, { $set: { syncedOverLimit: match.syncedOverLimit } });

    // Flush the committed delivery to listeners before optional commentary/scoring work.
    broadcast(matchId, ballEvent(ball));
    if (ball.isOverComplete) await scoreCompletedOver(match, ball).catch((error) => console.error('Over scoring failed:', error.message));
    generateCommentary(matchId, ball.seq, ball).catch((error) => console.error('Commentary generation failed:', error.message));

    if (stats.wickets >= 10 || stats.legalBalls >= match.maxOvers * 6 || (match.innings % 2 === 0 && match.target && stats.runs >= match.target)) {
      const ended = match.innings;
      await completeInnings(match, [...previousBalls, ball], stats);
      summariseInnings(matchId, ended, currentInningsBalls, stats).catch((error) => console.error('Summary failed:', error.message));
      if (ended >= 2) await restartDemo(match);
    } else if (ball.isOverComplete) {
      broadcast(matchId, {
        type: 'match',
        event: 'match:update',
        matchId,
        match: presentMatch(match, [...previousBalls, ball])
      });
    }
    return { ball: publicBall(ball) };
  });
}

app.post('/api/matches/:id/simulate', databaseReady, requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const result = await simulateMatch(req.params.id, req.body?.forceOutcome || 'random');
  return res.status(201).json(result);
}));

app.post('/api/simulate', databaseReady, requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const result = await simulateMatch(typeof req.body?.matchId === 'string' ? req.body.matchId : 'demo', req.body?.forceOutcome || 'random');
  return res.status(201).json(result);
}));

app.use('/api', (req, res) => res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` }));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body must contain valid JSON.' });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
  if (status === 500) console.error('Unhandled request error:', error.message);
  return res.status(status).json({ error: status === 500 ? 'Internal server error.' : error.message });
});

app.use((req, res, next) => {
  if (req.path === '/server.js') return res.sendStatus(404);
  return next();
});
app.use(express.static(frontendPath));

function setupWebSocket(server) {
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url, 'http://localhost');
    if (!isAllowedFrontendOrigin(request.headers.origin, request.headers.host)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceText = url.searchParams.get('since') || '0';
    const since = Number(sinceText);
    if (!Number.isSafeInteger(since) || since < 0) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      ws.matchId = matchId;
      ws.since = since;
      ws.replaying = true;
      ws.pending = [];
      if (!socketsByMatch.has(matchId)) socketsByMatch.set(matchId, new Set());
      socketsByMatch.get(matchId).add(ws);
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws) => {
    const matchId = ws.matchId;
    const deliver = (message) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    };
    Ball.find({ matchId, seq: { $gt: ws.since }, ...(ws.since ? {} : { archived: { $ne: true } }) }).sort({ seq: 1 }).lean()
      .then((replay) => {
        let lastSent = ws.since;
        for (const ball of replay) {
          if (ball.seq <= lastSent) continue;
          deliver(ballEvent(ball));
          lastSent = ball.seq;
        }
        const pendingBalls = ws.pending.filter((event) => event.type === 'ball').sort((a, b) => a.seq - b.seq);
        const pendingEvents = ws.pending.filter((event) => event.type !== 'ball');
        for (const event of pendingBalls) {
          if (event.seq <= lastSent) continue;
          deliver(event);
          lastSent = event.seq;
        }
        for (const event of pendingEvents) deliver(event);
        ws.pending = [];
        ws.lastSent = lastSent;
        ws.replaying = false;
      })
      .catch(() => {
        deliver({ type: 'error', error: 'Could not replay match history.' });
        ws.close(1011, 'Replay unavailable');
      });
    ws.on('close', () => {
      const sockets = socketsByMatch.get(matchId);
      sockets?.delete(ws);
      if (sockets && sockets.size === 0) socketsByMatch.delete(matchId);
    });
  });

  return { wss };
}

async function ensureDemoMatch() {
  let match = await Match.findById('demo');
  if (!match) {
    match = await Match.create(DEMO_MATCH);
    const balls = seedDemoBalls();
    await Ball.insertMany(balls);
  } else if (!(await Ball.exists({ matchId: 'demo' }))) {
    const balls = seedDemoBalls();
    await Ball.insertMany(balls);
    await Match.updateOne({ _id: 'demo' }, { $set: { lastSeq: balls.length, syncedOverLimit: 2 } });
  }

  const storedBalls = await Ball.find({ matchId: 'demo' }).sort({ seq: 1 }).lean();
  if (storedBalls.some((ball) => !ball.nextStriker || !ball.nextNonStriker)) {
    const repairedBalls = reconcileBatterState(storedBalls, match);
    const operations = repairedBalls.map((ball, index) => {
      const $set = {
        batter: ball.batter,
        nextStriker: ball.nextStriker,
        nextNonStriker: ball.nextNonStriker
      };
      if (ball.commentary !== storedBalls[index].commentary) $set.commentary = ball.commentary;
      return {
        updateOne: {
          filter: { _id: storedBalls[index]._id },
          update: { $set }
        }
      };
    });
    if (operations.length) await Ball.bulkWrite(operations);
  }
}

function startSimulator() {
  if (simulatorTimer) return;
  const scheduleNextBall = () => {
    simulatorTimer = setTimeout(async () => {
      if (mongoose.connection.readyState === 1) {
        try {
          await simulateMatch('demo');
        } catch (error) {
          console.error('Demo simulator failed:', error.message);
        }
      }
      scheduleNextBall();
    }, SIMULATION_INTERVAL_MS);
    simulatorTimer.unref?.();
  };
  scheduleNextBall();
}

async function startServer() {
  await connectRedis().catch((error) => console.error('Redis unavailable:', error.message));
  if (require.main === module) require('dotenv').config({ path: path.join(__dirname, '.env') });
  const port = Number(process.env.PORT) || 3000;
  const server = http.createServer(app);
  setupWebSocket(server);
  server.listen(port, '0.0.0.0', () => console.log(`Krikbuzz Live listening on port ${port}`));
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) {
    console.error('MongoDB is unavailable: configure MONGODB_URI to enable persisted API routes.');
    return server;
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    await ensureDemoMatch();
    if (process.env.SIMULATOR !== 'off') startSimulator();
    console.log('MongoDB connected; demo match simulator started.');
  } catch (error) {
    console.error('MongoDB connection failed: unable to establish database connection.');
  }
  return server;
}

if (require.main === module) startServer();

module.exports = {
  app,
  broadcast,
  extractGroundingSources,
  fetchCricketNews,
  getAiConfig,
  generateWithProvider,
  moderateChat,
  parseCricketNewsFeed,
  setupWebSocket,
  simulateMatch,
  startServer
};
