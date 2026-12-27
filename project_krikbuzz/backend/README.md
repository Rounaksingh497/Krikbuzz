# Krikbuzz Live backend

Node.js/Express backend with MongoDB persistence for users, the live `demo` match and its balls, over predictions, and chat messages. The server continues to serve the existing frontend and keeps all AI provider credentials on the server.

## Run locally

1. Use Node.js 20.19 or newer and start MongoDB.
2. Copy `.env.example` to `.env`; configure `MONGODB_URI` and a random `JWT_SECRET` of at least 32 characters. Set `FRONTEND_ORIGIN` to the exact origin(s) of a separately hosted frontend (comma-separated); leave it empty when using the frontend served by this backend. Add comma-separated administrator email addresses to `ADMIN_EMAILS` if needed.
3. Optionally set `AI_PROVIDER`, `AI_MODEL`, and `AI_API_KEY` for hosted chat moderation, match answers, and commentary. Supported providers are Gemini, Groq, and OpenRouter. `AI_CHAT_MODERATION_FALLBACK=local` uses built-in local checks for every chat message without calling the AI provider; this is less thorough than AI moderation. The default is `strict`. Never put provider credentials in frontend code or browser storage.
4. Run `npm install`, then `npm start` and open `http://localhost:3000`.

The daily cricket briefing uses Gemini Google Search grounding when available, with live RSS headlines from ESPNcricinfo, BBC Sport, and The Guardian as a fallback. `GET /api/news?date=YYYY-MM-DD` returns current-date headlines and publisher links using India time. Briefings refresh successfully no more often than once every 8 hours; failed attempts retry after a 5-minute backoff. Each browser caches the dated edition; a new date gets a fresh edition.

The demo match is seeded once, then its persisted simulator emits a ball every 2.5 seconds. Score and feed changes are applied incrementally in the browser rather than rebuilding the page. `GET /api/health` returns `{ "status": "ok" }`; API data routes return an explicit 503 while MongoDB is unavailable. WebSocket clients connect to `/ws?matchId=demo&since=<seq>`; historical balls are replayed in sequence before queued live events.

## Render backend with Vercel frontend

Deploy this directory as a Render Node web service with build command `npm ci`, start command `npm start`, and health-check path `/api/health`. Configure `MONGODB_URI`, `JWT_SECRET`, and any AI provider settings in Render's environment dashboard; never commit `.env`. For a Vercel-hosted frontend, set `FRONTEND_ORIGIN` to the Vercel site's exact `https://...` origin and set `window.KRIKBUZZ_API_BASE_URL` in `frontend/config.js` to this Render service's base URL. The frontend setting is public and must not contain API keys.

## API

- `POST /api/auth/signup`, `POST /api/auth/login`, and authenticated `GET /api/auth/me`
- `GET /api/matches` and `GET /api/matches/:id/balls?since=<seq>`
- Authenticated `POST` / `GET /api/matches/:id/predictions`
- `GET /api/leaderboard`
- `GET /api/news?date=YYYY-MM-DD` (live publisher RSS fallback, date interpreted in India time)
- `GET` / authenticated `POST /api/matches/:id/chat`
- `POST /api/matches/:id/ask` (answers only from saved match data)
- Admin-only `POST /api/matches/:id/simulate` with optional `{ "forceOutcome": "4" }`
- Existing server-side `/api/ai/status` and `/api/ai/generate` provider proxy

Signup always ignores client-supplied roles; only addresses in `ADMIN_EMAILS` receive the admin role. Passwords are bcrypt-hashed and sessions use signed JWTs.

## Validation

Run `npm test` and `npm run build` from this directory.
