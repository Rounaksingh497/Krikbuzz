const DEMO_MATCH = Object.freeze({
  _id: 'demo',
  status: 'live',
  format: 'T20I',
  series: 'Sri Lanka Tour of India 2026',
  title: 'IND vs SL — 2nd T20I',
  venue: 'Barabati Stadium, Cuttack',
  dateText: 'Dec 24, 2026 · 7:00 PM IST',
  teams: ['IND', 'SL'],
  maxOvers: 20,
  innings: 1,
  battingTeam: 'IND',
  bowlingTeam: 'SL',
  target: null,
  lastSeq: 12,
  syncedOverLimit: 2,
  freeHit: false
});

const DEMO_SEED_OUTCOMES = [1, 0, 4, 0, 1, 0, 0, 2, 1, 0, 4, 0];
const BATTERS = [
  'Abhishek Sharma',
  'Shubman Gill',
  'Suryakumar Yadav',
  'Tilak Varma',
  'Hardik Pandya',
  'Axar Patel',
  'Shivam Dube',
  'Arshdeep Singh',
  'Varun Chakaravarthy',
  'Sanju Samson',
  'Prince Yadav'
];
const BOWLERS = ['Maheesh Theekshana', 'Matheesha Pathirana', 'Wanindu Hasaranga', 'Nuwan Thushara'];
const DEMO_SQUADS = Object.freeze({
  IND: {
    batters: BATTERS,
    bowlers: ['Arshdeep Singh', 'Prince Yadav', 'Axar Patel', 'Varun Chakaravarthy', 'Shivam Dube']
  },
  SL: {
    batters: ['Pathum Nissanka', 'Lahiru Udara', 'Kusal Mendis', 'Kamindu Mendis', 'Dasun Shanaka', 'Janith Liyanage', 'Chamindu Wickramasinghe', 'Maheesh Theekshana', 'Tharindu Rathnayake', 'Nuwan Thushara', 'Eshan Malinga'],
    bowlers: BOWLERS
  }
});

function formatIndiaDateTime(date = new Date()) {
  const dateText = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(date);
  const timeText = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }).format(date).toUpperCase();
  return `${dateText} · ${timeText} IST`;
}

function publicUser(user) {
  return {
    id: String(user._id || user.id),
    email: user.email,
    name: user.name,
    role: user.role,
    points: user.points || 0,
    exactHits: user.exactHits || 0,
    closeHits: user.closeHits || 0,
    streak: user.streak || 0
  };
}

function seedDemoBalls() {
  const balls = DEMO_SEED_OUTCOMES.map((runs, i) => ({
    matchId: 'demo',
    seq: i + 1,
    innings: 1,
    overNumber: Math.floor(i / 6),
    ballInOver: (i % 6) + 1,
    overLabel: `${Math.floor(i / 6)}.${(i % 6) + 1}`,
    bowler: DEMO_SQUADS.SL.bowlers[Math.floor(i / 6) % DEMO_SQUADS.SL.bowlers.length],
    outcome: String(runs),
    batRuns: runs,
    extraRuns: 0,
    extraType: null,
    totalRuns: runs,
    isLegal: true,
    isWicket: false,
    isOverComplete: i % 6 === 5,
    speedKmh: 132,
    commentary: runs === 4 ? 'FOUR! Cleanly struck to the boundary.' : runs ? 'A quick single taken.' : 'Dot ball, well defended.',
    ts: Date.now() - (DEMO_SEED_OUTCOMES.length - i) * 3000
  }));
  return reconcileBatterState(balls, DEMO_MATCH);
}

function reconcileBatterState(balls, match) {
  const states = new Map();
  return balls.map((ball) => {
    const innings = Number(ball.innings) || 1;
    const teamIndex = (innings - 1) % match.teams.length;
    const battingTeam = match.teams[teamIndex];
    const lineup = DEMO_SQUADS[battingTeam]?.batters || BATTERS;
    const state = states.get(innings) || {
      striker: lineup[0],
      nonStriker: lineup[1],
      nextBatterIndex: 2
    };
    const batter = state.striker;
    let nextStriker = state.striker;
    let nextNonStriker = state.nonStriker;

    if (ball.isWicket) {
      nextStriker = lineup[state.nextBatterIndex] || `Batter ${state.nextBatterIndex + 1}`;
      state.nextBatterIndex += 1;
    }
    if ((Number(ball.totalRuns) || 0) % 2 === 1) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    }
    if (ball.isOverComplete) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    }

    states.set(innings, {
      striker: nextStriker,
      nonStriker: nextNonStriker,
      nextBatterIndex: state.nextBatterIndex
    });

    const repaired = {
      ...ball,
      batter,
      nextStriker,
      nextNonStriker
    };
    if (ball.batter && ball.batter !== batter && ball.commentary?.includes(ball.batter)) {
      repaired.commentary = buildCommentary({
        outcome: ball.outcome,
        batter,
        bowler: ball.bowler,
        totalRuns: ball.totalRuns,
        dismissalText: ball.dismissalText || `c fielder b ${ball.bowler}`
      });
    }
    return repaired;
  });
}

function resolveBatterName(name, lineup) {
  const placeholder = /^Batter (\d+)$/.exec(name || '');
  return placeholder ? lineup[Number(placeholder[1]) - 1] || name : name;
}

function scoreBalls(balls, innings) {
  const rows = balls.filter((ball) => ball.innings === innings);
  const runs = rows.reduce((sum, ball) => sum + ball.totalRuns, 0);
  const wickets = rows.filter((ball) => ball.isWicket).length;
  const legalBalls = rows.filter((ball) => ball.isLegal).length;
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const crr = legalBalls ? (runs / (legalBalls / 6)).toFixed(2) : '0.00';
  return { runs, wickets, legalBalls, overs, crr };
}

function nextPredictionOver(balls, innings) {
  const currentOverIndex = Math.floor(scoreBalls(balls, innings).legalBalls / 6);
  const currentOverHasStarted = balls.some((ball) => ball.innings === innings && ball.overNumber === currentOverIndex);
  const targetOverIndex = currentOverIndex + (currentOverHasStarted ? 1 : 0);
  const targetOverHasStarted = balls.some((ball) => ball.innings === innings && ball.overNumber === targetOverIndex);
  return targetOverHasStarted ? null : targetOverIndex + 1;
}

function moderationDecision(configured, result, fallbackMode = 'strict') {
  if (!configured) return { allowed: true };
  if (result?.status !== 200) {
    if (fallbackMode === 'local' && [502, 503, 504].includes(result?.status)) {
      return { allowed: true, mode: 'local-fallback' };
    }
    return {
      allowed: false,
      status: result?.status === 504 ? 503 : 502,
      reason: 'Chat moderation is unavailable; the message was not saved.'
    };
  }
  try {
    const parsed = JSON.parse(result.text);
    if (!parsed || typeof parsed.allowed !== 'boolean') throw new Error('Invalid moderation response.');
    if (parsed.allowed === false) {
      return {
        allowed: false,
        status: 422,
        reason: typeof parsed.reason === 'string' ? parsed.reason.slice(0, 200) : 'Message violates chat safety rules.'
      };
    }
    return { allowed: true };
  } catch {
    return {
      allowed: false,
      status: 502,
      reason: 'Chat moderation returned an invalid response; the message was not saved.'
    };
  }
}

function isGroundedAskAnswer(answer, facts, deterministicAnswer) {
  if (typeof answer !== 'string' || !answer.trim() || answer.length > 2000) return false;
  const source = JSON.stringify(facts);
  const sourceNumbers = new Set(source.match(/\b\d+(?:\.\d+)?\b/g) || []);
  const verifiedNumbers = typeof deterministicAnswer === 'string'
    ? new Set(deterministicAnswer.match(/\b\d+(?:\.\d+)?\b/g) || [])
    : sourceNumbers;
  const answerNumbers = answer.match(/\b\d+(?:\.\d+)?\b/g) || [];
  if (answerNumbers.some((number) => !sourceNumbers.has(number) || !verifiedNumbers.has(number))) return false;

  const sourceWords = new Set([
    ...(source.match(/\b[A-Z][A-Za-z'-]{2,}\b/g) || []),
    ...(source.match(/\b[A-Z]{2,}\b/g) || [])
  ].map((word) => word.toLowerCase()));
  const safeTerms = new Set([
    'according', 'after', 'are', 'at', 'ball', 'balls', 'batting', 'bowling', 'cricket', 'delivery',
    'dot', 'four', 'from', 'has', 'have', 'in', 'innings', 'is', 'match', 'need', 'no', 'of', 'on',
    'over', 'overs', 'rate', 'run', 'runs', 'score', 'six', 'target', 'the', 'there', 'this', 'to',
    'was', 'were', 'wicket', 'wickets', 'with'
  ]);
  const answerWords = [
    ...(answer.match(/\b[A-Z][A-Za-z'-]{2,}\b/g) || []),
    ...(answer.match(/\b[A-Z]{2,}\b/g) || [])
  ];
  return answerWords.every((word) => safeTerms.has(word.toLowerCase()) || sourceWords.has(word.toLowerCase()));
}

function presentMatch(match, balls) {
  const score = scoreBalls(balls, match.innings);
  const scores = {};
  for (const team of match.teams) scores[team] = null;
  for (const summary of match.inningsSummaries || []) {
    if (summary.team) scores[summary.team] = `${summary.runs}/${summary.wickets} (${summary.overs})`;
  }
  scores[match.battingTeam] = `${score.runs}/${score.wickets} (${score.overs})`;

  return {
    id: match._id || match.id,
    status: match.status,
    format: match.format,
    series: match.series,
    title: match.title,
    venue: match.venue,
    dateText: matchIdFrom(match) === 'demo' && match.status === 'live'
      ? formatIndiaDateTime()
      : match.dateText,
    teams: match.teams,
    squads: matchIdFrom(match) === 'demo' ? DEMO_SQUADS : undefined,
    maxOvers: match.maxOvers,
    innings: match.innings,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    target: match.target,
    lastSeq: match.lastSeq,
    syncedOverLimit: match.syncedOverLimit,
    freeHit: match.freeHit,
    scores,
    score: `${match.battingTeam} ${score.runs}/${score.wickets} (${score.overs})`,
    runs: score.runs,
    wickets: score.wickets,
    overs: score.overs,
    crr: score.crr,
    legalBalls: score.legalBalls
  };
}

function makeBall({ match, balls, forceOutcome }) {
  const inningsBalls = balls.filter((ball) => ball.innings === match.innings);
  const legalBalls = inningsBalls.filter((ball) => ball.isLegal).length;
  const overNumber = Math.floor(legalBalls / 6);
  const ballInOver = (legalBalls % 6) + 1;
  const battingLineup = DEMO_SQUADS[match.battingTeam]?.batters || BATTERS;
  const bowlingLineup = DEMO_SQUADS[match.bowlingTeam]?.bowlers || BOWLERS;
  let outcome = forceOutcome || 'random';
  if (outcome === 'random') {
    const n = Math.random();
    outcome = n < 0.25 ? '0'
      : n < 0.55 ? '1'
        : n < 0.66 ? '2'
          : n < 0.68 ? '3'
            : n < 0.82 ? '4'
              : n < 0.88 ? '6'
                : n < 0.93 && !match.freeHit ? 'W'
                  : n < 0.97 ? 'Wd' : 'Nb';
  }
  if (!['0', '1', '2', '3', '4', '6', 'W', 'Wd', 'Nb'].includes(String(outcome))) {
    const error = new Error('forceOutcome must be one of 0, 1, 2, 3, 4, 6, W, Wd, or Nb.');
    error.status = 400;
    throw error;
  }
  outcome = String(outcome);

  const lastBall = inningsBalls[inningsBalls.length - 1];
  const striker = resolveBatterName(lastBall?.nextStriker || lastBall?.batter || battingLineup[0], battingLineup);
  const nonStriker = resolveBatterName(lastBall?.nextNonStriker
    || battingLineup.find((name) => name !== striker)
    || battingLineup[1], battingLineup);
  const batter = striker;
  const bowler = bowlingLineup[overNumber % bowlingLineup.length];
  const isLegal = outcome !== 'Wd' && outcome !== 'Nb';
  const isWicket = outcome === 'W' && !match.freeHit;
  const batRuns = /^[0-6]$/.test(outcome) ? Number(outcome) : 0;
  const extraRuns = outcome === 'Wd' || outcome === 'Nb' ? 1 : 0;
  const extraType = extraRuns ? outcome : null;
  const totalRuns = batRuns + extraRuns;
  const isOverComplete = isLegal && ballInOver === 6;
  let nextStriker = striker;
  let nextNonStriker = nonStriker;
  if (isWicket) {
    const wicketsBeforeDelivery = inningsBalls.filter((ball) => ball.isWicket).length;
    nextStriker = battingLineup[wicketsBeforeDelivery + 2] || `Batter ${wicketsBeforeDelivery + 3}`;
  }
  if (totalRuns % 2 === 1) [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
  if (isOverComplete) [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
  const seq = (match.lastSeq || 0) + 1;
  const ts = Date.now();
  const dismissalText = isWicket ? `c fielder b ${bowler}` : '';
  const overLabel = isLegal ? `${overNumber}.${ballInOver}` : `${overNumber}.${legalBalls % 6} (${extraType})`;

  match.freeHit = outcome === 'Nb' ? true : outcome === 'Wd' ? match.freeHit : false;
  return {
    matchId: match._id || match.id,
    seq,
    innings: match.innings,
    overNumber,
    ballInOver,
    overLabel,
    batter,
    nextStriker,
    nextNonStriker,
    bowler,
    outcome,
    batRuns,
    extraRuns,
    extraType,
    totalRuns,
    isLegal,
    isWicket,
    isOverComplete,
    speedKmh: 130 + Math.floor(Math.random() * 15),
    commentary: buildCommentary({ outcome, batter, bowler, totalRuns, dismissalText }),
    ts,
    dismissalText,
    freeHit: match.freeHit
  };
}

function buildCommentary({ outcome, batter, bowler, totalRuns, dismissalText }) {
  if (outcome === 'W') return `WICKET! ${batter} is out — ${dismissalText}.`;
  if (outcome === '4') return `FOUR! ${batter} drives ${bowler} to the boundary.`;
  if (outcome === '6') return `SIX! ${batter} launches ${bowler} over the ropes.`;
  if (outcome === 'Wd') return `${bowler} strays wide; one extra run.`;
  if (outcome === 'Nb') return `No-ball from ${bowler}; a free hit follows.`;
  return totalRuns ? `${batter} takes ${totalRuns} run${totalRuns === 1 ? '' : 's'} off ${bowler}.` : `${batter} defends a dot ball from ${bowler}.`;
}

function isSupportedAsk(question) {
  const asksForStoredData = /\b(score|scorer|run|runs|wicket|wickets|over|overs|ball|balls|target|team|teams|batting|bowling|batter|bowler|player|innings|rate|crr|last|recent|total|four|fours|six|sixes|boundary|venue|date|where|when)\b/i.test(question);
  const asksForUnsupportedData = /\b(weather|forecast|pitch|news|history|injur(?:y|ies)|odds|betting|politics|tomorrow|next match|last match|player biography)\b/i.test(question);
  return asksForStoredData && !asksForUnsupportedData;
}

function buildLocalAnswer(question, match, balls) {
  const score = scoreBalls(balls, match.innings);
  const inningsBalls = balls.filter((ball) => ball.innings === match.innings);
  const requestedOver = question.match(/\bover\s+(\d+)\b/i);
  if (requestedOver) {
    const overNumber = Number(requestedOver[1]) - 1;
    const overBalls = inningsBalls.filter((ball) => ball.overNumber === overNumber);
    if (!overBalls.length) return `There are no stored deliveries for over ${requestedOver[1]} of this innings.`;
    const runs = overBalls.reduce((total, ball) => total + ball.totalRuns, 0);
    const wickets = overBalls.filter((ball) => ball.isWicket).length;
    return `Over ${requestedOver[1]} produced ${runs} run${runs === 1 ? '' : 's'}${wickets ? ` and ${wickets} wicket${wickets === 1 ? '' : 's'}` : ''}.`;
  }
  if (/\b(venue|where)\b/i.test(question)) return `The match is being played at ${match.venue}.`;
  if (/\b(date)\b/i.test(question)) return `The match date is ${match.dateText}.`;
  if (/\btarget\b/i.test(question)) {
    return match.target
      ? `${match.battingTeam} need ${Math.max(0, match.target - score.runs)} runs to reach the target of ${match.target}.`
      : `There is no chase target yet; ${match.battingTeam} are batting first.`;
  }
  if (/\b(six|sixes|four|fours|boundary)\b/i.test(question)) {
    const fours = inningsBalls.filter((ball) => ball.batRuns === 4).length;
    const sixes = inningsBalls.filter((ball) => ball.batRuns === 6).length;
    return `In this innings ${match.battingTeam} have hit ${fours} four${fours === 1 ? '' : 's'} and ${sixes} six${sixes === 1 ? '' : 'es'}.`;
  }
  if (/\b(player|batter|top scorer|most runs)\b/i.test(question)) {
    const batters = new Map();
    for (const ball of inningsBalls) {
      const current = batters.get(ball.batter) || { runs: 0, balls: 0 };
      current.runs += ball.batRuns;
      if (ball.isLegal) current.balls += 1;
      batters.set(ball.batter, current);
    }
    const top = [...batters.entries()].sort((a, b) => b[1].runs - a[1].runs)[0];
    return top ? `${top[0]} is the leading scorer with ${top[1].runs} runs from ${top[1].balls} balls in this innings.` : 'No batter data has been recorded in this innings yet.';
  }
  if (/\b(bowler|most wickets)\b/i.test(question)) {
    const wicketsByBowler = new Map();
    for (const ball of inningsBalls) {
      if (ball.isWicket) wicketsByBowler.set(ball.bowler, (wicketsByBowler.get(ball.bowler) || 0) + 1);
    }
    const top = [...wicketsByBowler.entries()].sort((a, b) => b[1] - a[1])[0];
    return top ? `${top[0]} has taken ${top[1]} wicket${top[1] === 1 ? '' : 's'} in this innings.` : 'No wickets have been recorded in this innings yet.';
  }
  if (/\b(last|recent)\b/i.test(question)) {
    const recent = inningsBalls.slice(-6);
    return recent.length
      ? `The last ${recent.length} deliveries were ${recent.map((ball) => `${ball.overLabel}: ${ball.outcome}`).join(', ')}.`
      : 'No deliveries have been recorded in this innings yet.';
  }
  return `${match.battingTeam} are ${score.runs}/${score.wickets} after ${score.overs} overs (run rate ${score.crr}). ${match.bowlingTeam} are bowling in innings ${match.innings} of ${match.title}.`;
}

function matchIdFrom(match) {
  return match?._id || match?.id || 'demo';
}

module.exports = {
  BATTERS,
  BOWLERS,
  DEMO_MATCH,
  DEMO_SQUADS,
  buildCommentary,
  buildLocalAnswer,
  formatIndiaDateTime,
  isSupportedAsk,
  isGroundedAskAnswer,
  makeBall,
  matchIdFrom,
  moderationDecision,
  nextPredictionOver,
  presentMatch,
  publicUser,
  reconcileBatterState,
  scoreBalls,
  seedDemoBalls
};
