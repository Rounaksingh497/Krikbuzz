# Krikbuzz Live — Implementation-Ready Project Plan

**Status**: Planning
**Created**: 2026-12-24
**Mode**: Planning

## 1. Project Overview

Krikbuzz Live is a real-time cricket match experience with a live score/state timeline, replayable event history, a deterministic match-ball simulator, fan predictions and leaderboards, role-based moderation and administration, and grounded AI match summaries. The implementation must remain correct when events arrive late, clients reconnect, or one of many service instances receives a request.

The current workspace contains starter files in `frontend/` but no application implementation. The `backend/` folder is present in the workspace description but is not currently populated. This plan preserves both folders and treats `frontend/` as the SPA and `backend/` as the API/runtime boundary.

## 2. Requirements Summary

### In Scope
- Live match state and chronological ball/event timeline.
- WebSocket/SSE-compatible replay, cursoring, ordering, deduplication, and catch-up.
- Match-ball simulator with deterministic seeded playback and administrative controls.
- Authenticated predictions with explicit lock thresholds and server-side scoring.
- User, moderator, and administrator roles.
- Post, reaction, and report moderation with audit logs.
- Grounded AI summaries that cite only stored match facts and expose unsupported/unknown values.
- Enforced rate limits, idempotency, pagination, and stable error contracts.
- Operational dashboards for health, lag, replay, prediction, and moderation metrics.
- Responsive UI with accessible, keyboard-operable interactions.

### Out of Scope for the First Release
- Native mobile applications.
- Publicly traded fantasy money, betting, payments, or prize fulfilment.
- Direct ingestion of a commercial cricket feed unless credentials and a feed contract are supplied.
- Automatic moderation decisions that ban users without a human/moderator action.

### User Roles
| Role | Allowed actions |
|---|---|
| FAN | Read public matches; maintain profile; make unlocked predictions; submit chat/posts/reports |
| MODERATOR | Review reports; hide/remove fan content; apply temporary mute; view audit records |
| OPERATOR | Start/pause/resume/reset simulator; seed demo matches; read service diagnostics |
| ADMIN | Grant/revoke roles; manage match and configuration; perform all moderator/operator actions |

Role checks occur server-side on every mutating route. The UI hides actions only for UX; it is never authorization.

## 3. System Architecture

### Recommended Stack
- **Frontend**: Semantic HTML, CSS, and browser JavaScript; use responsive CSS and accessible native controls without a frontend framework.
- **Backend**: Node.js + JavaScript + Express for REST endpoints and the simulator. Keep the existing `frontend/` and `backend/` folders.
- **Database**: MongoDB, accessed through the official Node.js driver or Mongoose. MongoDB is the persistent source of truth for users, matches, balls, predictions, and chat.
- **Real-time transport**: The `ws` package with the browser's native `WebSocket` API. This provides the exact raw JSON WebSocket contract at `/ws?matchId=<id>&since=<seq>`.
- **Cache/pub/sub**: Start without Redis for the single-instance MVP. Add Redis Pub/Sub when multiple API instances need to fan out the same ball events.
- **AI**: Call a hosted LLM from the backend using an environment-provided API key. Keep deterministic match state independent from provider availability.
- **Operations**: Start locally with environment variables and MongoDB; deploy the Node service and MongoDB to a hosting provider of choice. Add centralized logs and metrics as traffic grows.
- **Identity**: Use password hashing (bcrypt or Argon2) and signed Bearer JWTs to satisfy signup/login. New accounts receive the `fan` role; seed or securely configure the `admin` account outside public signup.

### Runtime Components
1. **SPA** calls REST APIs and establishes one authenticated real-time connection per tab/session.
2. **API** validates JWT, role, request schema, idempotency, and cursor shape.
3. **Match Event Ingestor** is the only writer of canonical ball documents. It accepts simulator events and appends them to MongoDB.
4. **Score projection** updates the match snapshot from saved balls; it can be rebuilt by replaying the ball collection.
5. **Prediction logic** locks entries and scores them from persisted over totals, using MongoDB unique indexes and transactions where supported.
6. **Chat moderation** checks message text and rate limits before saving or broadcasting it.
7. **AI service** reads match facts from MongoDB, generates grounded commentary/answers, and never writes model output into canonical score state.

### Scaling Target
The first release targets the evaluation's 50 concurrent clients and under-one-second delivery using a single Express/`ws` instance. For 100,000 consumers, separate REST writes from fan-out and avoid database reads per socket. Each API replica:
- Serves public snapshot endpoints with Redis/database read-through caching.
- Receives a bounded fan-out stream from Redis Pub/Sub when scaled across instances.
- Keeps no authoritative match state in process memory.
- Uses heartbeat and last-seen presence only for bounded dashboards, not per-user matchmaking.
- Returns 202 for expensive or batch operations; polling/job endpoints are used for completion.

For scale-out, run multiple Node instances behind a load balancer and use Redis Pub/Sub to relay each committed ball to the WebSocket server instances. Size MongoDB indexes and connection pools from measured load; add replicas/caching only after load tests show the bottleneck.

## 4. Technical Stack

| Area | Choice | Reason |
|---|---|---|
| Frontend | HTML + CSS + JavaScript | Matches the developer's existing stack experience; no framework required |
| API | Node.js + JavaScript + Express | Familiar REST server and middleware ecosystem |
| Real-time | `ws` package + browser WebSocket | Implements the required raw JSON `/ws` contract directly |
| Database | MongoDB | Document model fits match, ball, prediction, and chat records |
| Scale-out adapter | Redis Pub/Sub, optional | Cross-instance broadcasts when a single Node process is no longer enough |
| Jobs | Node background worker/timer | Simulator, prediction scoring, commentary, and moderation tasks |
| Observability | Structured Node logs and host metrics | Track event lag, errors, and connected clients |

## 5. Data Model

### MongoDB Collections
- `users`: name, normalized email, password hash, role (`fan` or `admin`), and timestamps.
- `matches`: match metadata, status, current innings, derived score snapshot, next sequence number, and timestamps.
- `balls`: one document per delivery, with `matchId`, increasing integer `seq`, innings/over/ball numbers, batter/bowler, runs, extras, wicket, legal-ball flag, commentary, and timestamp.
- `predictions`: `matchId`, `userId`, innings, over, bucket, status, points, and timestamps.
- `chatMessages`: `matchId`, `userId`, text, moderation status, and timestamp.
- `simulatorRuns`: match ID, run state, seed, and last emitted sequence.
- `moderationLogs`: action, actor, target, reason, and timestamp.
- `aiResponses`: answer/commentary, source sequence, citations, model, and generation timestamp.

### Integrity Rules
- Create a unique compound index on `{ matchId: 1, seq: 1 }` for ball ordering and replay.
- Create a unique compound index on `{ matchId: 1, userId: 1, innings: 1, over: 1 }` to enforce one prediction per fan per over.
- Use an atomic MongoDB `findOneAndUpdate` on the match sequence counter when assigning `seq`; persist the ball before broadcasting.
- For atomic counter-and-ball writes, run MongoDB as a replica set (MongoDB Atlas does this by default) and use a transaction. If a transaction fails, do not broadcast; retry safely.
- Keep saved balls append-only; corrections should be represented explicitly rather than silently rewriting prior deliveries.
- Use MongoDB transactions for multi-document prediction scoring when running a replica set; keep the MVP data flow safe to retry if an operation is repeated.

## 6. Design System & UI

**UI approach:** Semantic HTML with custom CSS and browser JavaScript; no component library is required.

The UI uses a match-first dark scoreboard shell with high-contrast, accessible live status indicators and a compact mobile layout.

### Required Screens
- `/matches`: live/upcoming/completed match cards with concise status and filters.
- `/matches/:matchId`: live score, timeline, mini scorecard, AI summary, fan predictions, and moderation/report controls.
- `/matches/:matchId/replay`: ordered event playback with cursor, speed, pause, resume, jump-to-sequence, and live-vs-replay indicator.
- `/predictions`: open/locked/resolved predictions and earned points.
- `/leaderboard`: all-time and period tabs, pagination, and signed-in rank.
- `/profile`: identity, preferences, avatar, and notification settings.
- `/moderation`: report queue and audit history (MODERATOR/ADMIN only).
- `/admin/simulator`: seed/run/pause/reset controls (OPERATOR/ADMIN only).

### Interaction Contracts
- The UI maintains a monotonic `lastSeq` per match and ignores lower/equal sequence events.
- A reconnect sends `Last-Event-ID` or `sinceSeq`; server returns missed events before live subscription changes.
- Locked predictions show a countdown and remain disabled if the client clock disagrees.
- AI summaries show each cited event/sequence and an explicit “AI-generated” label.
- Loading, empty, stale, reconnecting, and degraded live states are distinct.

## 7. API and WebSocket Contract

### REST Prefix and Evaluation Compatibility
The required evaluation paths below are the public contract and must be implemented exactly as written, without requiring a `/v1` prefix. Additional versioned routes may be added later, but must not replace or change these paths or response shapes. Time fields are RFC3339 UTC, IDs are strings (the demo match ID is exactly `demo`), and JSON is `application/json`.

### Core Endpoints
| Method | Path | Auth | Contract |
|---|---|---|---|
| GET | `/api/health` | No | Exactly `{ "status": "ok" }` |
| POST | `/api/auth/signup` | No | Body `{email,password,name}`; returns `{token,user}` |
| POST | `/api/auth/login` | No | Body `{email,password}`; returns `{token,user}` |
| GET | `/api/matches` | Public | Match list including the always-live match with `id: "demo"` |
| GET | `/api/matches/:id/balls?since=<seq>` | Public | `{ "balls": [...] }`; every ball with `seq > since`, ascending |
| POST | `/api/matches/:id/predictions` | FAN+ | Body `{innings,over,bucket}`; bucket is exactly `0-5`, `6-10`, or `11+` |
| GET | `/api/matches/:id/leaderboard` | Public | Current prediction leaderboard |
| POST | `/api/matches/:id/chat` | FAN+ | Body `{text}`; over-limit or moderated abuse returns HTTP 422 |
| POST | `/api/matches/:id/ask` | FAN+ | Body `{question}`; returns `{ "answer": "..." }` |
| POST | `/api/matches/:id/simulate` | ADMIN only | Starts/controls simulation; enforce the role on the server |
| GET | `/api/matches/:id` | Public, optional | Snapshot and projection version |
| GET | `/api/matches/:id/events?sinceSeq=&limit=` | Public, optional | General event replay extension |
| POST | `/api/moderation/reports` | FAN+ | Optional report workflow extension |
| POST | `/api/moderation/reports/:id/resolve` | ADMIN, optional | Optional moderation workflow extension |

Compatibility rules: protect admin simulation with a server-verified Bearer token and role; store passwords using a password-hashing function and never return password fields; keep the required signup/login response shape. Additional `moderator` or `operator` roles are optional extensions, not substitutes for the required `fan` and `admin` roles.

### Stable Error Schema
```json
{
  "error": {
    "code": "PREDICTION_LOCKED",
    "message": "Predictions for this question are locked.",
    "requestId": "uuid",
    "fieldErrors": []
  }
}
```

Use 400 validation, 401 unauthenticated, 403 forbidden, 404 missing, 409 stale/duplicate state, 423 prediction or moderation lock, 429 rate limited, 503 dependency unavailable. Include `Retry-After` for 429/503 where applicable.

### WebSocket Contract
- The evaluator-facing raw WebSocket endpoint is `/ws?matchId=<id>&since=<seq>`. Each delivered ball is a JSON message with `"type": "ball"` and an increasing integer `"seq"`. Do not wrap required ball messages in a Socket.IO packet or a different envelope.
- Hub/event channel: `match:{matchId}`.
- Server event envelope:
```json
{
  "id": "uuid",
  "matchId": "uuid",
  "seq": 1042,
  "eventType": "BALL_COMPLETED",
  "occurredAt": "2026-12-24T06:15:50Z",
  "payload": {},
  "sourceEventId": "feed-or-sim-id",
  "snapshotVersion": 218
}
```
- `MATCH_SNAPSHOT { match, state, lastSeq }`
- `MATCH_EVENT { envelope }`
- `PREDICTION_LOCKED { matchId, questionKey, lockedAt, seq }`
- `PREDICTION_RESOLVED { predictionId, result, pointsAwarded }`
- `MODERATION_EVENT { targetId, status }` only to authorized moderator channels
- `SIMULATOR_STATE { runId, status, currentSeq, speed }`
- `HEARTBEAT { serverTime }`

### Replay Ordering and Resumption
1. The canonical ball store assigns a monotonically increasing integer `seq` per match when each ball is committed.
2. `GET /api/matches/:id/balls?since=N` is the required authoritative ball catch-up source; optional general-event endpoints do not replace it.
3. Clients maintain `lastSeq`, accept only `seq > lastSeq`, and sort by `seq` before rendering.
4. A gap in sequences triggers catch-up rather than silently accepting live events.
5. Duplicates are removed by `(matchId, id/sourceEventId)`.
6. Replay reconstructs state by applying events from the snapshot with `seq <= cursor`; no replay result is later than the requested cursor.
7. Live events older than the requested replay cursor are ignored, while replay events use a per-run cursor separate from live `lastSeq`.
8. A new connection to `/ws` sends `since`; the server registers the live subscription and captures a high-water sequence atomically, sends every missed ball after `since` through that high-water mark in order, then drains buffered live balls in sequence order. This prevents a ball from being lost in the replay-to-live handoff.
9. The demo simulator emits at least one ball every three seconds indefinitely. Every ball is persisted before broadcast; scoreboard state counts legal balls only, and run rate is derived from runs divided by legal overs.

No client or AI service may invent or backfill a match sequence.

### Prediction Locking and Scoring
- Each prediction is keyed by match, fan, innings, and over; enforce at most one prediction per fan per over with a MongoDB unique compound index.
- Accept only the three required buckets (`0-5`, `6-10`, `11+`). Lock submissions when that over starts, using the canonical innings/over state rather than a client clock.
- Submission verifies the authenticated fan and lock state against the match's current innings/over. MongoDB is authoritative; Redis is not needed for the single-instance MVP.
- After the over completes, score 10 points for the correct bucket, 3 for an adjacent bucket, and 0 otherwise; update the leaderboard idempotently.
- Resolution runs idempotently after canonical ball documents prove the over's total runs; use MongoDB transactions when deployed as a replica set.
- Scoring formula and result version are immutable configuration; changes create a new rule version.
- Idempotency keys use `(userId, route, key)` and return the original response for repeated submissions.

### Grounded AI and Moderation
- AI input is allowlisted: match metadata, canonical event rows, and pre-approved statistics.
- Output must contain only claims backed by source event IDs/sequences or explicitly mark `UNVERIFIED`.
- Every response stores `sourceEventSeq`, citations, model, prompt version, and generation time.
- Generation uses function/tool calls or structured JSON that are validated against the cited facts.
- AI chat is not allowed to initiate state changes or cite live external sources.
- Content moderation checks text and generated summary reports before public fan display.
- All hidden/removed content remains in the audit store; moderators can reverse an action.
- Prompt/output logging excludes authentication tokens and personal data beyond moderation need.

## 8. Implementation Phases

### Phase 1 — Contracts and Foundation
- Create a plain HTML/CSS/JavaScript frontend and a Node.js/Express JavaScript backend.
- Establish MongoDB collections/indexes, JWT validation, request context, audit fields, and structured logging.
- Implement health, match snapshot, event list, and stable error envelope.
- Exit criterion: contract tests pass and a match can be loaded end-to-end.

### Phase 2 — Canonical Events and Replay
- Implement append-only event transaction, sequence allocation, idempotency and replay endpoint.
- Implement a rebuildable score projection and reconnect catch-up; Redis is deferred until multi-instance deployment.
- Add simulator that emits canonical events from deterministic seed and exposes no direct state mutation.
- Exit criterion: replay of 10,000 events reproduces state exactly and reconnect gaps are complete.

### Phase 3 — Fan Features
- Build match center, timeline, prediction UI, leaderboard, profile and moderation report flow.
- Implement prediction lock and scoring worker.
- Add accessibility, responsive states, pagination and stale/live indicators.
- Exit criterion: a user can submit, revise, lock, score and inspect a prediction.

### Phase 4 — AI and Moderation Operations
- Build grounded summary jobs and citation UI.
- Build moderator report queue and role-grant audit UI.
- Add moderation rate limits and AI fallback behavior.
- Exit criterion: summaries cannot show unsupported facts or trigger hidden action changes.

### Phase 5 — Scale and Hardening
- Introduce Redis Pub/Sub fan-out, autoscaling, load tests and MongoDB tuning.
- Exercise 100k concurrent fan-out with synthetic events.
- Add disaster recovery, backups, retention, alerts and incident runbooks.
- Exit criterion: agreed latency/error budgets pass for sustained load.

## 9. Testing and Evaluation

### Automated Tests
- Unit: sequence ordering, replay reconstruction, prediction formulas, role policy, moderation transitions.
- Contract: OpenAPI request/response and WebSocket envelope validation.
- Integration: MongoDB integration tests, including unique-index and transaction behavior.
- End-to-end: reconnect, replay, prediction lock, scoring, moderation and simulator reset.
- Property/fuzz: event permutation, duplicate ingestion, cursor jumps and out-of-order packets.
- Security: JWT/JWKS rotation, authorization matrix, idempotency abuse, rate-limit bypass, SSRF and prompt injection.
- AI: fact/citation recall, unsupported claim detection, hallucination, stale snapshot, and prompt-injection test suite.
- Load: first verify 50 live clients under one second; later test higher fan-out, MongoDB capacity, and Redis Pub/Sub failover.

### Required Evaluation Metrics
- Event replay completeness and exact final state match.
- Median/p95/p99 event delivery latency.
- WebSocket reconnect recovery success.
- Prediction lock false-accept/false-lock count.
- Scoring correction and idempotency pass rate.
- AI citation precision/recall and unsupported claim rate.
- Moderator action reversal and audit completeness.
- REST 5xx rate, Redis hit ratio, database deadlock count and job backlog.

### Test Fixtures
- Full test match with ties, wickets, no-ball, wide, DLS-style delay, score correction and replay from sequence zero.
- Deterministic simulator seed covering normal, pause/resume, reset and duplicate event delivery.
- AI snapshot fixture with disputed but absent facts, stale data and conflicting sources.

## 10. Deployment and Scaling

### Deployment Topology
- Serve the static HTML/CSS/JavaScript frontend from the same Express app initially, or host it separately as static files.
- Deploy the Node.js/Express API and simulator as one service for the MVP.
- Use MongoDB Atlas or another managed MongoDB deployment with backups and network access controls.
- Store JWT secrets and AI provider keys in the host's secret manager/environment, never in browser JavaScript or committed files.
- For multiple Node instances, add Redis Pub/Sub; do not introduce it before the single-instance implementation is working.

### CI/CD
- Separate build and test jobs for shared contracts, backend and frontend.
- MongoDB index setup and backward-compatible document changes before deployment.
- Staged deployment: 10% API traffic, replay/simulator smoke tests, then full traffic.
- Retained build artifacts, SBOM, secret scanning and container vulnerability scan.
- Blue-green or revision-based deploy for API; database additive migrations before application release.

### Scaling Controls
- API autoscale on CPU and concurrent connections.
- Worker queues scale on backlog and no consumer-in-process state.
- Load-test real WebSocket connections before production scale-up.
- Redis is introduced for cross-instance fan-out only when needed; never store full ball history only in Redis.
- Add MongoDB archival/partitioning strategy only if measured event volume requires it.

### Resilience
- Keep prediction-lock decisions based on persisted match/over state; fail closed if MongoDB is unavailable.
- Rebuild projections from events rather than relying only on cached state.
- Circuit-break AI/Blob dependencies and serve deterministic match state without AI.
- Reconciliation job checks event count, projection version and prediction resolution every minute.
- Backups include PITR and a documented restore drill.

## 11. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Event duplication or out-of-order replay | Canonical sequence and source ID uniqueness; gap catch-up |
| Prediction race at deadline | Database transaction, server lock rule and idempotency |
| AI invents facts | Strict allowlist, citations, structured validation and no state tools |
| WebSocket collapse at 100k connections | Redis Pub/Sub, horizontal Node scaling, backpressure, and a managed fan-out service if needed |
| Moderator abuse | Immutable audit, least privilege and dual approval for role grants if policy requires |
| Feed/simulator divergence | Canonical event writer and replay-derived projection checks |
| Hot match database saturation | Indexed match/sequence queries, bounded snapshots, asynchronous projections, and scale MongoDB after load testing |
| Stale UI state | Snapshot version, monotonic cursor and reconnect catch-up |
