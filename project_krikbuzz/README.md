# Krikbuzz Live
Real-time cricket match centre: Node/Express, WebSocket, MongoDB, Groq, plain HTML/JS.

## Run
`cd backend && npm ci`, copy `.env.example` to `.env`, set `MONGODB_URI`, `JWT_SECRET`, `AI_API_KEY`, then `npm start`. Tests: `npm test`.

Two instances: set the same `REDIS_URL` and `MONGODB_URI` on both, and `SIMULATOR=off` on the second.

## Design
- **Missed balls:** every ball has an increasing `seq`. A client reconnects with `since=<seq>`; stored balls are replayed first while live events are queued, then flushed without duplicates.
- **Grounded AI:** player and score answers are computed from stored balls. AI only rephrases, and replies with unverified numbers are discarded.
- **At 100,000 fans:** one Node process's WebSocket fan-out and the replay queries after a mass reconnect break first. Add instances behind Redis, cache recent balls, and stagger reconnects.

## Limits
AI commentary depends on provider quota; a template line shows when AI is unavailable. Only the previous game is kept for replay.
