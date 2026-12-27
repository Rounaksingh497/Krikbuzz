# 🏏 Krikbuzz Live

A real-time cricket match centre with AI. An always-running demo T20 (India vs Sri Lanka) delivers ball-by-ball updates to every connected fan, with predictions, a leaderboard, moderated chat and match Q&A.

## Live demo

| Service | Link |
|---|---|
| Web app (Vercel) | `https://krikbuzz-frontend-d323.vercel.app` |
| API (Render) | https://krikbuzz-1-38wh.onrender.com |
| Health check | https://krikbuzz-1-38wh.onrender.com/api/health |

## Features

- **Accounts and roles:** sign up and log in with `fan` and `admin` roles enforced on the server.
- **Live match:** a ball about every 2.5 seconds, with runs, wickets, legal overs, run rate and scorecard. The demo loops forever.
- **Reconnect replay:** clients send their last sequence number and receive the balls they missed.
- **Predictions:** guess the next over's runs (`0-5`, `6-10`, `11+`). Exact bucket scores 10, adjacent scores 3.
- **Fan chat:** real-time, limited to 5 messages per 10 seconds, with AI moderation.
- **AI:** ball commentary, grounded "Ask the match" answers and innings summaries.
- **Extras:** cricket news headlines, voice questions, wicket notifications and offline caching.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML, JavaScript, Tailwind CSS |
| Backend | Node.js, Express |
| Real time | WebSocket (`ws`), optional Redis pub/sub |
| Database | MongoDB (Mongoose) |
| Auth | JWT bearer tokens, hashed passwords |
| AI | Groq (Gemini and OpenRouter also supported) |
| Hosting | Vercel (frontend), Render (backend) |

## Architecture

```text
Browser (Vercel)
   │  REST + WebSocket
   ▼
Express API + WebSocket hub (Render) ──► Groq
   │            ▲
   ▼            │
MongoDB     Ball simulator        Redis (optional, multi-instance)
```

## Project structure

```text
backend/
  server.js     API, WebSocket hub, simulator, AI
  domain.js     scoring, squads, grounding rules
  models.js     database schemas
  test/         automated tests
frontend/
  index.html    page layout
  app.js        client logic
  config.js     backend URL
  sw.js         offline caching
```

## Run locally

Requirements: Node.js 20.19+ and MongoDB.

```bash
git clone https://github.com/Rounaksingh497/Krikbuzz.git
cd Krikbuzz/backend
npm ci
cp .env.example .env    # Windows: copy .env.example .env
npm start
```

Fill in `.env` before `npm start`, then open http://localhost:3000.

## Environment variables

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | Database connection string (required) |
| `JWT_SECRET` | Random text, 32+ characters (required) |
| `PORT` | Server port, default 3000 |
| `ADMIN_EMAILS` | Comma-separated emails that sign up as admin |
| `FRONTEND_ORIGIN` | Exact frontend URL(s) allowed to call the API |
| `AI_PROVIDER` | `groq` |
| `AI_MODEL` | `openai/gpt-oss-120b` |
| `AI_COMMENTARY_MODEL` | Commentary model, default `openai/gpt-oss-20b` on Groq |
| `AI_API_KEY` | Your provider key |
| `AI_CHAT_MODERATION_FALLBACK` | `strict` uses AI moderation; `local` skips it |
| `REDIS_URL` | Optional, for multiple instances |
| `SIMULATOR` | Set `off` on additional instances |

Never commit `.env`.

## API

| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/health` | Public |
| POST | `/api/auth/signup`, `/api/auth/login` | Public |
| GET | `/api/auth/me` | Signed in |
| GET | `/api/matches` | Public |
| GET | `/api/matches/:id/balls?since=<seq>` | Public |
| POST | `/api/matches/:id/predictions` | Signed in |
| GET | `/api/matches/:id/leaderboard` | Public |
| GET | `/api/matches/:id/chat` | Public |
| POST | `/api/matches/:id/chat` | Signed in |
| POST | `/api/matches/:id/ask` | Public |
| POST | `/api/matches/:id/simulate` | Admin |
| WebSocket | `/ws?matchId=demo&since=<seq>` | Public |

## Deployment

**Backend (Render):** leave Root Directory empty, build with `cd backend && npm ci`, start with `cd backend && npm start`, and set the environment variables above.

**Frontend (Vercel):** set Root Directory to `frontend` with no build command. Put the Render URL in `frontend/config.js`, and set `FRONTEND_ORIGIN` on Render to the Vercel URL.

## Tests

```bash
cd backend
npm test
```

## Design decisions

**How does a reconnecting fan get missed balls?**
Every ball has an increasing `seq`. The client reconnects with `since=<seq>`. Stored balls are sent first while new events are queued, then the queue is sent without duplicates.

**How is the AI stopped from inventing stats?**
Player and score answers are calculated from stored balls. AI rephrasing is discarded if it contains unverified numbers, and unsupported questions are refused. Commentary and summaries are prompted to use only match data.

**What breaks first at 100,000 fans?**
WebSocket fan-out on one Node process, and the database replay queries after many fans reconnect together. The plan is more instances behind Redis, a recent-ball cache and staggered reconnects.

## Known limitations

- AI commentary depends on provider quota; a template line shows when AI is unavailable.
- Only the current and previous demo games are kept for replay.
- Predictions reset with each new demo game; earned points remain.
- Wicket notifications work only while the app is open.
- Load has not been tested at large scale, and Redis has not been tested with two instances.
- Squads and match data are simulated, not official.
