# Krikbuzz Live — Setup, Testing & Deployment Guide

This guide walks you step by step through running **Krikbuzz Live** on your own computer and deploying it to production.

---

## 1. Prerequisites
- **Docker Desktop** (or Docker Engine with Compose) — runs PostgreSQL 16 cleanly
- **Python 3.12+**
- **Node.js 20+ / npm**
- *(Optional)* A **Google Gemini API key** from Google AI Studio (the app runs safely with grounded fallbacks if left blank)

---

## 2. Environment Configuration Guide

Copy the template in the project root:
```bash
cp .env.example .env
```

Important variables (never commit `.env` to Git):

| Variable | Purpose | Production Note |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL connection (`postgresql+asyncpg://...`) | Use your managed Postgres URL; `postgres://` is auto-normalized |
| `JWT_SECRET` | Signs login JWT tokens | Generate with `python3 -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Seeds the server-side admin account | Change immediately to a strong private password |
| `SEED_FAN_EMAIL` / `SEED_FAN_PASSWORD` | Optional demo fan test account | Leave blank to disable in production if desired |
| `GEMINI_API_KEY` | Google Gemini API key (backend only) | Keep strictly on backend; leave blank for grounded fallbacks |
| `GEMINI_MODEL` | Gemini model name | Default: `gemini-2.5-flash` |
| `GEMINI_TIMEOUT_SECONDS` | Per-call AI timeout | Default: `4.0` |
| `SIMULATOR_ENABLED` | Runs continuous demo loop (`id="demo"`) | Set `true` for the always-live demo |
| `SIMULATOR_INTERVAL_MS` | Delay between auto-bowled balls | Default: `2500` (clamped `<= 3000`) |
| `DEMO_MATCH_MAX_OVERS` | Overs per innings | Default: `5` |
| `CORS_ORIGINS` | Allowed frontend origins (comma-separated) | Set to your exact deployed frontend URL |
| `VITE_API_BASE_URL` | Frontend REST base URL | Leave empty in Vite dev (uses proxy); set in prod |
| `VITE_WS_BASE_URL` | Frontend WebSocket base URL | Use `wss://...` when frontend is served over `https://` |

---

## 3. Running Locally (Step by Step)

### Step A — Start PostgreSQL 16
```bash
docker compose up -d db
docker compose ps
```
Wait until `krikbuzz-postgres` shows `(healthy)`.

### Step B — Start the FastAPI Backend (Terminal 1)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate      # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Verify:
- Health check: `curl http://localhost:8000/api/health` → `{"status":"ok"}`
- Interactive OpenAPI docs: `http://localhost:8000/docs`

### Step C — Start the React + Vite Frontend (Terminal 2)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api` and `/ws` directly to `http://127.0.0.1:8000`.

### Alternative — Run PostgreSQL + Backend with Docker Compose
```bash
docker compose up -d --build
```

---

## 4. Running Automated Tests & Builds

### Backend test suite (requires PostgreSQL running)
```bash
cd backend
source .venv/bin/activate
pytest -v -s
```
Runs unit tests, API contract tests, RBAC checks, 50-client WebSocket fan-out benchmark, prediction lock/scoring tests, chat rate limit (`429`) & AI moderation (`422`) tests, Gemini fallback tests, and static security checks.

### Frontend production build
```bash
cd frontend
npm run build
```

### Validate Docker Compose configuration
```bash
docker compose config --quiet
```

---

## 5. Production Deployment Instructions

> **Status:** The repository is **deployment-ready** (Dockerfiles, Nginx SPA config, `.env.example`, PostgreSQL URL normalization, and WSS support are included). No cloud deployment has been executed yet.

### A. Managed PostgreSQL (Persistent Storage)
Provision a persistent PostgreSQL 15/16 instance (e.g., **Neon**, **Supabase**, **Render Postgres**, **Railway Postgres**, or **Google Cloud SQL**).
- Copy the connection string (`postgresql://...`). The backend automatically normalizes it to `postgresql+asyncpg://...`.
- Tables (`users`, `matches`, `balls`, `predictions`, `chat_messages`), the `demo` match, and env-configured accounts are initialized idempotently on backend startup.

### B. Backend Service (FastAPI + WebSockets)
Deploy `backend/` using [backend/Dockerfile](file:///home/antigravity/krikbuzz-live/backend/Dockerfile) to a host that supports **long-lived WebSocket connections** (e.g., **Google Cloud Run**, **Render**, **Railway**, or **Fly.io**):
1. Set all required environment variables from `.env.example` (including `ENVIRONMENT=production`, a strong random `JWT_SECRET`, `DATABASE_URL`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, optional `GEMINI_API_KEY`, and `CORS_ORIGINS=https://your-frontend-domain`).
2. Ensure the platform listens on `$PORT` (already wired in `backend/Dockerfile`: `--port ${PORT:-8000}`).
3. **WebSocket notes:**
   - Use **`--workers 1`** while using the in-memory WebSocket hub (multiple workers would need Redis Pub/Sub so fans on Worker 1 receive broadcasts emitted by Worker 2).
   - Enable session affinity / long request timeout (e.g. `3600s` on Cloud Run) so WebSocket connections stay open smoothly.
   - Verify `https://<backend-domain>/api/health` returns `{"status":"ok"}` and `wss://<backend-domain>/ws?matchId=demo&since=0` streams live `type: "ball"` frames.

### C. Frontend Service (React + Vite)
Deploy `frontend/` to **Vercel**, **Netlify**, or **Cloud Run** (using [frontend/Dockerfile](file:///home/antigravity/krikbuzz-live/frontend/Dockerfile) + [frontend/nginx.conf](file:///home/antigravity/krikbuzz-live/frontend/nginx.conf)):
1. Set **build-time** public environment variables (see `frontend/.env.example`):
   - `VITE_API_BASE_URL=https://<your-backend-domain>`
   - `VITE_WS_BASE_URL=wss://<your-backend-domain>`
2. Never add `GEMINI_API_KEY`, `JWT_SECRET`, or database credentials to frontend env vars.
3. Verify the live site works in an **incognito browser window** with no console errors, live score updates, predictions, chat, and Ask the Match.
