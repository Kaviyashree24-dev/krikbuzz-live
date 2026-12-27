# Krikbuzz Live — Live Cricket Match Centre with AI

A real-time, full-stack cricket match centre built for **India AI Open — Round 2** (Full Stack Developer — Build).

> **Demo Match Notice:** Match `id="demo"` (*Mumbai Mavericks vs Bengaluru Strikers*) is a **simulated demo match** (5 overs per innings, looping continuously at ~2.5s per ball). It is explicitly labeled as a demo simulation across the UI and API and does not claim to be real cricket data.

## Live Deployment

- **Frontend (Vercel):** https://krikbuzz-live-three-flame.vercel.app/
- **Backend API (Render):** https://krikbuzz-live-api-nd0f.onrender.com
- **Health Check:** https://krikbuzz-live-api-nd0f.onrender.com/api/health
- **Database:** PostgreSQL (Neon, persistent)

---

## Feature Status

| Req | Feature | Status |
| --- | --- | --- |
| **M1** | Auth & Roles (`bcrypt` + `PyJWT`, `fan` & `admin` enforced server-side) | ✅ Complete & tested |
| **M2** | Live Feed (sequenced balls, legal-ball overs, wides/no-balls/byes/leg-byes, exact RR, FoW) | ✅ Complete & tested |
| **M3** | Realtime WebSockets (`/ws?matchId=<id>&since=<seq>`, ordered reconnect replay, 50-client `< 1s`) | ✅ Complete & tested |
| **M4** | Over Predictions (`0-5`, `6-10`, `11+`, update before lock, strict lock, 10/3/0 scoring, live leaderboard) | ✅ Complete & tested |
| **M5** | Fan Chat (realtime WS, 5 msgs / 10s rate limit → `429`, AI moderation → `422`) | ✅ Complete & tested |
| **M6** | AI Commentary (non-blocking async) + Grounded "Ask the Match" (never invents stats) | ✅ Complete & tested |
| **M7** | Responsive mobile-first **Navy Blue & Gold** UI (`#172033` / `#101827` / `#243247` / `#F59E0B`) across Home, Dashboard, Live Scores, Matches, Rankings, News & AI, Statistics (with live bar charts), Predictions, Fan Chat, About, Settings & Profile, Auth, Logout, and Admin Console | ✅ Complete & verified |
| **G2** | AI 3-highlight innings summary after each innings | ✅ Complete & tested |
| **G1** | Redis Pub/Sub multi-instance WS scaling | 📋 Documented in [ARCHITECTURE.md](ARCHITECTURE.md) |
| **Bonus** | Offline PWA scorecard, wicket push notifications, voice Ask the Match | 📋 Not implemented (future work) |

---

## Required API Contract

| Route | Method | Auth | Notes |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | Returns exact `{"status": "ok"}` |
| `/api/auth/signup` | `POST` | Public | `{email, password, name}` → `{"token", "user"}` (always `role="fan"`) |
| `/api/auth/login` | `POST` | Public | `{email, password}` → `{"token", "user"}` |
| `/api/auth/me` | `GET` | Bearer | Safe profile (never exposes `password_hash`) |
| `/api/matches` | `GET` | Public | Lists matches including always-live `demo` |
| `/api/matches/{id}/balls?since={seq}` | `GET` | Public | Returns `{"balls": [...]}` for `seq > since`, ordered ASC |
| `/api/matches/{id}/summary` | `GET` | Public | Full scoreboard, batting/bowling cards, extras, FoW, overs |
| `/ws?matchId={id}&since={seq}` | `WS` | Public | Replays missed balls in order, then streams live `ball`, `commentary`, `chat`, `leaderboard`, `innings_summary`, `match_status` |
| `/api/matches/{id}/predictions` | `POST` | Bearer | `{innings, over, bucket}` (`0-5`, `6-10`, `11+`); updates allowed before lock, `409` after |
| `/api/matches/{id}/predictions/me` | `GET` | Bearer | Private predictions for the signed-in user only |
| `/api/matches/{id}/leaderboard` | `GET` | Public | Ranked aggregated scores (never exposes unlocked picks) |
| `/api/matches/{id}/chat` | `GET` / `POST` | Public / Bearer | `POST {text}` — `429` over 5 msgs/10s, `422` on abusive content |
| `/api/matches/{id}/ask` | `POST` | Public | `{question}` → `{"answer", "grounded", "source", "facts_used"}` |
| `/api/matches/{id}/simulate` | `POST` | **Admin only** | `step`, `pause`, `resume`, `reset` (`401` unauth, `403` fan) |

---

## Quick Start (Local)

Full step-by-step instructions and production deployment steps live in [SETUP.md](SETUP.md).

```bash
# 1. Configure environment (never commit .env)
cp .env.example .env

# 2. Start PostgreSQL 16
docker compose up -d db

# 3. Run FastAPI backend (Terminal 1)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 4. Run React + Vite frontend (Terminal 2)
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** (API docs: **http://localhost:8000/docs**).

### Test Logins
Accounts are seeded idempotently from your `.env` values on startup (never hardcoded in source):
- **Admin:** `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` (see `.env.example`)
- **Demo Fan:** `SEED_FAN_EMAIL` / `SEED_FAN_PASSWORD` (see `.env.example`)
- Or create a new fan account in the UI (`POST /api/auth/signup` always assigns `fan`).

---

## Running Tests & Production Build

```bash
# Backend automated test suite (PostgreSQL must be running)
cd backend && source .venv/bin/activate && pytest -v -s

# Frontend production build
cd frontend && npm run build
```

---

## Submission Summary — "What you built, in 3 lines" (draft, < 600 chars)

> Krikbuzz Live is a real-time cricket match centre with a continuous 5-over simulated demo match, live scoreboard, detailed scorecards, over predictions with locking/scoring, moderated fan chat, and grounded AI commentary, innings summaries, and Q&A. Built with React/Vite/Tailwind on the frontend, FastAPI + WebSockets + PostgreSQL on the backend, JWT/bcrypt auth with server-side RBAC, monotonic sequence replay for reconnects, and Google Gemini with strict fact-sheet grounding and safe fallbacks. Next, I would add Redis pub/sub for horizontal WebSocket scaling, Redis rate limits, and offline PWA support.

---

## AI Usage Log

- Used an AI coding assistant (Antigravity) during architecture planning, scaffolding, writing backend/frontend modules, automated tests, and documentation across Phases 1–8.
- Runtime AI inside the app uses the **Google Gemini API** (`google-genai` SDK, backend-only `GEMINI_API_KEY`) for:
  1. Fan chat moderation (paired with a deterministic safety-net filter)
  2. Non-blocking 1-line ball commentary grounded strictly in delivery data
  3. Grounded "Ask the Match" Q&A using computed PostgreSQL summaries only
  4. 3-highlight innings summaries (G2)
- Safe grounded fallbacks run automatically whenever `GEMINI_API_KEY` is blank, invalid, rate-limited, or times out.

---

## Documentation
- [ARCHITECTURE.md](ARCHITECTURE.md) — system diagram, ER data model, reconnect replay sequence, trade-offs, and 100k-fan scaling notes
- [SETUP.md](SETUP.md) — environment config guide, local setup, testing, and production deployment steps
- [.env.example](.env.example) & [frontend/.env.example](frontend/.env.example) — environment templates (placeholders only)
