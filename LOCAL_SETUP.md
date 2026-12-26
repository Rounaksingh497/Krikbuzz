# Run Krikbuzz locally

Needs Node.js 20.19+ and MongoDB (installed locally, Atlas, or `docker compose up -d` in this folder).

1. `cd backend`
2. `npm ci`
3. Copy `.env.example` to `.env` (Windows: `copy .env.example .env`, macOS/Linux: `cp .env.example .env`).
4. In `.env`, set `JWT_SECRET` to any random text of 32+ characters. Put your Groq key after `AI_API_KEY=` (never commit `.env`).
5. `npm start`, then open http://localhost:3000 (do not double-click `index.html`).

Daily news and AI need internet access. With Groq, news shows live publisher headlines.
