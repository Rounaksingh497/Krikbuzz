const test = require('node:test');
const assert = require('node:assert/strict');
const {
  BATTERS,
  DEMO_MATCH,
  DEMO_SQUADS,
  buildLocalAnswer,
  formatIndiaDateTime,
  isGroundedAskAnswer,
  isSupportedAsk,
  makeBall,
  moderationDecision,
  nextPredictionOver,
  presentMatch,
  publicUser,
  reconcileBatterState,
  scoreBalls,
  seedDemoBalls
} = require('../domain');

test('demo seed has ordered, client-ready deliveries and corresponding live metadata', () => {
  const balls = seedDemoBalls();
  assert.equal(balls.length, 12);
  assert.deepEqual(balls.map((ball) => ball.seq), Array.from({ length: 12 }, (_, i) => i + 1));
  assert.ok(balls.every((ball) => ['seq', 'innings', 'overNumber', 'ballInOver', 'overLabel', 'batter', 'nextStriker', 'nextNonStriker', 'bowler', 'outcome', 'batRuns', 'extraRuns', 'extraType', 'totalRuns', 'isLegal', 'isWicket', 'speedKmh', 'commentary', 'ts'].every((field) => field in ball)));
  assert.deepEqual(balls.slice(0, 7).map((ball) => ball.batter), [
    'Abhishek Sharma', 'Shubman Gill', 'Shubman Gill', 'Shubman Gill',
    'Shubman Gill', 'Abhishek Sharma', 'Shubman Gill'
  ]);
  assert.equal(balls[5].nextStriker, 'Shubman Gill');
  const match = presentMatch(DEMO_MATCH, balls);
  assert.equal(match.id, 'demo');
  assert.equal(match.dateText, formatIndiaDateTime());
  assert.equal(match.lastSeq, 12);
  assert.equal(match.innings, 1);
  assert.equal(match.squads.IND.batters[1], 'Shubman Gill');
  assert.ok(match.score);
  assert.ok(match.scores.IND);
});

test('live demo date and time are formatted in India time', () => {
  assert.equal(
    formatIndiaDateTime(new Date('2026-12-27T04:22:00.000Z')),
    '27/12/2026 · 9:52 AM IST'
  );
});

test('score counts legal deliveries and includes extra runs', () => {
  const balls = [
    { innings: 1, totalRuns: 1, isLegal: true, isWicket: false },
    { innings: 1, totalRuns: 1, isLegal: false, isWicket: false },
    { innings: 1, totalRuns: 4, isLegal: true, isWicket: true }
  ];
  assert.deepEqual(scoreBalls(balls, 1), { runs: 6, wickets: 1, legalBalls: 2, overs: '0.2', crr: '18.00' });
});

test('simulator preserves monotonic sequence and models wides and free hits', () => {
  const match = { ...DEMO_MATCH, lastSeq: 20, freeHit: false };
  const wide = makeBall({ match, balls: [], forceOutcome: 'Wd' });
  assert.equal(wide.seq, 21);
  assert.equal(wide.isLegal, false);
  assert.equal(wide.totalRuns, 1);
  const noBall = makeBall({ match, balls: [], forceOutcome: 'Nb' });
  assert.equal(noBall.seq, 21);
  assert.equal(match.freeHit, true);
  assert.throws(() => makeBall({ match, balls: [], forceOutcome: 'bad' }), { status: 400 });
});

test('simulator keeps batter names aligned with strike changes, wickets, and team lineups', () => {
  const seed = seedDemoBalls();
  const match = { ...DEMO_MATCH, lastSeq: 12, freeHit: false };
  const single = makeBall({ match, balls: seed, forceOutcome: '1' });
  assert.equal(single.batter, 'Shubman Gill');
  assert.equal(single.nextStriker, 'Abhishek Sharma');
  assert.equal(single.nextNonStriker, 'Shubman Gill');

  const wicket = makeBall({ match, balls: seed, forceOutcome: 'W' });
  assert.equal(wicket.batter, 'Shubman Gill');
  assert.equal(wicket.nextStriker, 'Suryakumar Yadav');
  assert.equal(wicket.nextNonStriker, 'Abhishek Sharma');

  const secondInnings = { ...DEMO_MATCH, innings: 2, battingTeam: 'SL', bowlingTeam: 'IND' };
  const slDelivery = makeBall({ match: secondInnings, balls: [], forceOutcome: '0' });
  assert.equal(slDelivery.batter, DEMO_SQUADS.SL.batters[0]);
  assert.equal(slDelivery.bowler, DEMO_SQUADS.IND.bowlers[0]);
});

test('demo lineup names the seventh through ninth batters and resolves stored placeholders', () => {
  assert.deepEqual(DEMO_SQUADS.IND.batters.slice(6, 9), [
    'Shivam Dube', 'Arshdeep Singh', 'Varun Chakaravarthy'
  ]);

  const priorBalls = Array.from({ length: 5 }, (_, index) => ({
    innings: 1,
    isWicket: true,
    nextStriker: index === 4 ? 'Batter 7' : 'Axar Patel',
    nextNonStriker: 'Hardik Pandya',
    totalRuns: 0
  }));
  const match = { ...DEMO_MATCH, lastSeq: 5, freeHit: false };
  const seventhBatter = makeBall({
    match,
    balls: priorBalls,
    forceOutcome: 'W'
  });
  assert.equal(seventhBatter.batter, 'Shivam Dube');
  assert.equal(seventhBatter.nextStriker, 'Arshdeep Singh');

  const eighthBatter = makeBall({
    match,
    balls: [...priorBalls, seventhBatter],
    forceOutcome: 'W'
  });
  assert.equal(eighthBatter.batter, 'Arshdeep Singh');
  assert.equal(eighthBatter.nextStriker, 'Varun Chakaravarthy');

  const ninthBatter = makeBall({
    match,
    balls: [...priorBalls, seventhBatter, eighthBatter],
    forceOutcome: '0'
  });
  assert.equal(ninthBatter.batter, 'Varun Chakaravarthy');
});

test('legacy ball history is repaired into a consistent striker sequence', () => {
  const legacyBalls = seedDemoBalls().map((ball, index) => {
    const { nextStriker, nextNonStriker, ...legacyBall } = ball;
    return { ...legacyBall, batter: BATTERS[index % 2] };
  });
  const repaired = reconcileBatterState(legacyBalls, DEMO_MATCH);
  assert.equal(repaired[0].batter, 'Abhishek Sharma');
  assert.equal(repaired[1].batter, 'Shubman Gill');
  assert.equal(repaired[5].nextStriker, 'Shubman Gill');
  assert.equal(repaired[11].nextStriker, 'Shubman Gill');
});

test('public user omits credentials and match questions answer from saved ball records', () => {
  const user = publicUser({ _id: 'u1', email: 'fan@example.test', name: 'Fan', role: 'fan', passwordHash: 'secret' });
  assert.equal(user.id, 'u1');
  assert.equal('passwordHash' in user, false);

  const balls = seedDemoBalls();
  assert.equal(isSupportedAsk('What is the current score?'), true);
  assert.equal(isSupportedAsk('Who is the top scorer?'), true);
  assert.equal(isSupportedAsk('What is the weather tomorrow?'), false);
  assert.equal(isSupportedAsk('What is the score and the weather?'), false);
  assert.match(buildLocalAnswer('Who is the top scorer?', DEMO_MATCH, balls), /runs from .* balls/);
  assert.match(buildLocalAnswer('What happened in over 1?', DEMO_MATCH, balls), /Over 1 produced/);
});

test('prediction target follows the frontend zero-based index and locks once that target starts', () => {
  const seed = seedDemoBalls();
  assert.equal(nextPredictionOver([], 1), 1);
  assert.equal(nextPredictionOver(seed, 1), 3);

  const currentOverInProgress = [...seed, {
    innings: 1, overNumber: 2, totalRuns: 1, isLegal: true
  }];
  assert.equal(nextPredictionOver(currentOverInProgress, 1), 4);

  const completedCurrentOver = [
    ...seed,
    ...Array.from({ length: 6 }, (_, index) => ({ innings: 1, overNumber: 2, totalRuns: 0, isLegal: true, seq: 13 + index }))
  ];
  assert.equal(nextPredictionOver(completedCurrentOver, 1), 4);
  const targetOverStarted = [...completedCurrentOver, {
    innings: 1, overNumber: 3, totalRuns: 0, isLegal: true
  }];
  assert.equal(nextPredictionOver(targetOverStarted, 1), 5);
  assert.notEqual(4, nextPredictionOver(targetOverStarted, 1));
});

test('configured moderation fails closed on provider errors and malformed output', () => {
  assert.deepEqual(moderationDecision(true, { status: 502 }), {
    allowed: false,
    status: 502,
    reason: 'Chat moderation is unavailable; the message was not saved.'
  });
  assert.equal(moderationDecision(true, { status: 504 }).status, 503);
  assert.equal(moderationDecision(true, { status: 200, text: 'not json' }).status, 502);
  assert.equal(moderationDecision(true, { status: 200, text: '{"allowed":false}' }).status, 422);
  assert.deepEqual(moderationDecision(false, { status: 502 }), { allowed: true });
});

test('local moderation fallback handles provider outages but not AI rejections', () => {
  assert.deepEqual(moderationDecision(true, { status: 502 }, 'local'), {
    allowed: true,
    mode: 'local-fallback'
  });
  assert.deepEqual(moderationDecision(true, { status: 504 }, 'local'), {
    allowed: true,
    mode: 'local-fallback'
  });
  assert.equal(moderationDecision(true, { status: 200, text: '{"allowed":false}' }, 'local').status, 422);
});

test('model answers must use numbers and names grounded in complete stored facts', () => {
  const balls = seedDemoBalls();
  const facts = { match: presentMatch(DEMO_MATCH, balls), balls };
  const deterministicAnswer = buildLocalAnswer('What is the current score?', DEMO_MATCH, balls);
  assert.equal(isGroundedAskAnswer(deterministicAnswer, facts, deterministicAnswer), true);
  assert.equal(isGroundedAskAnswer('IND are 999/0 after 2.0 overs.', facts, deterministicAnswer), false);
  assert.equal(isGroundedAskAnswer('Virat Kohli scored 13 runs.', facts, deterministicAnswer), false);
});
