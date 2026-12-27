# Krikbuzz Live: Architecture

## 1. Overview

```text
             ┌──────────────────────────────┐
             │  Browser client (Vercel)     │
             │  HTML + JS + service worker  │
             └──────┬───────────────┬───────┘
                REST│               │WebSocket
             ┌──────▼───────────────▼───────┐
             │  Node.js server (Render)     │
             │  Express API · WebSocket hub │──► Groq (LLM)
             │  Ball simulator              │──► News RSS feeds
             └──────┬───────────────┬───────┘
                    ▼               ▼
                 MongoDB      Redis (optional)
```

One Node process runs the API, the WebSocket hub and the simulator. This keeps deployment simple for a demo.

## 2. Components

| Component | File | Responsibility |
|---|---|---|
| API and hub | `backend/server.js` | Routes, auth, WebSocket, simulator, AI calls |
| Domain logic | `backend/domain.js` | Ball generation, scoring, squads, grounding checks |
| Data models | `backend/models.js` | MongoDB schemas |
| Client | `frontend/app.js` | Views, live updates, reconnect |
| Offline cache | `frontend/sw.js` | Network first, cached copy when offline |

## 3. Data model

| Collection | Key fields | Rule |
|---|---|---|
| User | email, passwordHash, role, points | Unique email |
| Match | innings, target, lastSeq, inningsSummaries | One `demo` match |
| Ball | matchId, seq, innings, over, outcome, archived | Unique `(matchId, seq)` |
| Prediction | userId, innings, over, bucket, points | Unique per user, match, innings and over |
| ChatMessage | userId, text, ts | Up to 500 characters |

The scoreboard is calculated from stored balls, so it can't drift from the ball feed. Wides and no-balls don't count as legal balls.

## 4. Life of a ball

1. The simulator takes a per-match lock, so two balls can't be written at once.
2. It generates the delivery from the current game's balls.
3. It increments `lastSeq` in MongoDB and saves the ball.
4. It broadcasts the ball to connected clients.
5. If the over ended, it scores pending predictions.
6. AI commentary runs in the background and arrives as a separate message.
7. If the innings ended, it creates a summary. After the second innings it starts a new game.

## 5. Real time and replay

- Clients connect to `/ws?matchId=demo&since=<seq>`.
- The server queues new events while it reads missed balls from the database.
- It sends missed balls in order, then the queued events, skipping duplicates.
- The client retries with increasing delays after a disconnect.

`lastSeq` never resets. When a new game starts, the previous game's balls are marked `archived`, so a reconnecting client can still receive them.

## 6. AI design

| Task | Approach | If AI fails |
|---|---|---|
| Commentary | Generated from a few ball fields, without blocking the feed | Template line stays; AI pauses 30 seconds |
| Ask the match | Facts computed from stored balls; unsupported questions refused | Computed answer is returned |
| Chat moderation | Model returns allow or block; blocked messages get HTTP 422 | In `strict` mode, the message is not saved |
| Innings summary | Three computed highlights, rewritten by the model | Highlights are shown as text |

Commentary and summaries rely on prompt instructions. Their wording is not verified as strictly as match answers.

## 7. Security

- Passwords are hashed and requests use JWT bearer tokens.
- Admin role is checked on the server.
- Cross-origin access is limited to configured frontend origins.
- AI keys stay in server environment variables.
- Known gap: `/api/ai/generate` needs no login and relies on rate limiting.

## 8. Scaling

With `REDIS_URL` set, events are published to Redis and each instance forwards them to its own clients. Only one instance should run the simulator (`SIMULATOR=off` on the others).

| Bottleneck at large scale | Planned fix |
|---|---|
| WebSocket fan-out on one process | More instances behind a load balancer and Redis |
| Replay queries after mass reconnects | Cache recent balls; add random reconnect delay |
| Ball generation slows as a game grows | Keep running match state in memory or Redis |
| AI quota | Higher limits and a job queue |
| Single simulator instance | Leader election for failover |

Redis events are not stored, so a client connected to an instance that loses Redis may miss live updates until it reconnects. Some in-memory state, such as match locks, is per instance.

## 9. Trade-offs

- **Plain JavaScript instead of a framework:** no build step, but `app.js` is large.
- **MongoDB:** flexible match documents, with unique indexes to stop duplicates.
- **Simulator inside the API process:** simple to run, but it stops if the server sleeps.
