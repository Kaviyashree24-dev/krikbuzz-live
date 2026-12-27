"""End-to-end mandatory API contract and static security audit tests (Phase 8)."""

import json
import re
import uuid
from pathlib import Path

import httpx
import websockets
from httpx import AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Match, User
from app.rate_limiter import chat_rate_limiter


async def test_full_mandatory_api_contract_end_to_end(
    live_server: dict, db_session: AsyncSession
) -> None:
    """Verify every required hackathon contract route and exact JSON shape."""
    http_base, ws_base = live_server["http"], live_server["ws"]
    settings = get_settings()
    email = f"contract-{uuid.uuid4().hex[:8]}@example.com"
    temp_id = f"contract-{uuid.uuid4().hex[:6]}"

    db_session.add(
        Match(
            id=temp_id,
            title="Contract Check Match (Simulated Demo)",
            team_a="Team A",
            team_b="Team B",
            team_a_short="TMA",
            team_b_short="TMB",
            venue="Contract Stadium",
            max_overs=5,
            cycle=1,
            current_innings=1,
            status="live",
            is_demo=True,
            last_seq=0,
            sim_interval_ms=2500,
        )
    )
    await db_session.commit()

    try:
        async with httpx.AsyncClient(base_url=http_base, timeout=10.0) as hc:
            # 1. GET /api/health -> {"status": "ok"}
            r_health = await hc.get("/api/health")
            assert r_health.status_code == 200
            assert r_health.json() == {"status": "ok"}

            # 2. POST /api/auth/signup -> {"token": "...", "user": {...}}
            r_signup = await hc.post(
                "/api/auth/signup",
                json={"email": email, "password": "ContractPassword1!", "name": "Contract Fan"},
            )
            assert r_signup.status_code == 201
            assert "token" in r_signup.json() and r_signup.json()["user"]["role"] == "fan"
            assert "password_hash" not in r_signup.text

            # 3. POST /api/auth/login -> {"token": "...", "user": {...}}
            r_login = await hc.post(
                "/api/auth/login",
                json={"email": email, "password": "ContractPassword1!"},
            )
            assert r_login.status_code == 200
            fan_token = r_login.json()["token"]
            fan_id = r_login.json()["user"]["id"]
            chat_rate_limiter.reset(fan_id)
            fan_headers = {"Authorization": f"Bearer {fan_token}"}

            admin_login = await hc.post(
                "/api/auth/login",
                json={"email": settings.seed_admin_email, "password": settings.seed_admin_password},
            )
            admin_headers = {"Authorization": f"Bearer {admin_login.json()['token']}"}

            # 4. GET /api/matches (always includes 'demo')
            r_matches = await hc.get("/api/matches")
            assert r_matches.status_code == 200
            ids = [m["id"] for m in r_matches.json()["matches"]]
            assert "demo" in ids and temp_id in ids

            # 5. POST /api/matches/:id/predictions {innings, over, bucket}
            r_pred = await hc.post(
                f"/api/matches/{temp_id}/predictions",
                json={"innings": 1, "over": 1, "bucket": "6-10"},
                headers=fan_headers,
            )
            assert r_pred.status_code == 201

            # 6. POST /api/matches/:id/simulate is admin only
            assert (await hc.post(f"/api/matches/{temp_id}/simulate", json={"action": "step"})).status_code == 401
            assert (
                await hc.post(
                    f"/api/matches/{temp_id}/simulate", json={"action": "step"}, headers=fan_headers
                )
            ).status_code == 403

            # 7. WebSocket /ws?matchId=<id>&since=<seq> delivers type="ball" with increasing seq
            async with websockets.connect(f"{ws_base}/ws?matchId={temp_id}&since=0") as ws:
                r_sim = await hc.post(
                    f"/api/matches/{temp_id}/simulate",
                    json={"action": "step", "outcome": "4"},
                    headers=admin_headers,
                )
                assert r_sim.status_code == 200
                ws_ball = None
                for _ in range(5):
                    payload = json.loads(await ws.recv())
                    if payload.get("type") == "ball":
                        ws_ball = payload
                        break
                assert ws_ball is not None
                assert ws_ball["type"] == "ball"
                assert isinstance(ws_ball["seq"], int) and ws_ball["seq"] == 1

            # 8. GET /api/matches/:id/balls?since=0 -> {"balls": [...]}
            r_balls = await hc.get(f"/api/matches/{temp_id}/balls?since=0")
            assert r_balls.status_code == 200
            assert "balls" in r_balls.json()
            assert [b["seq"] for b in r_balls.json()["balls"]] == [1]

            # 9. GET /api/matches/:id/leaderboard
            r_lb = await hc.get(f"/api/matches/{temp_id}/leaderboard")
            assert r_lb.status_code == 200
            assert "leaderboard" in r_lb.json()

            # 10. POST /api/matches/:id/chat {text}
            r_chat = await hc.post(
                f"/api/matches/{temp_id}/chat",
                json={"text": "Great boundary to start the innings!"},
                headers=fan_headers,
            )
            assert r_chat.status_code == 201

            # 11. POST /api/matches/:id/ask {question} -> {"answer": "..."}
            r_ask = await hc.post(
                f"/api/matches/{temp_id}/ask",
                json={"question": "What is the current score?"},
            )
            assert r_ask.status_code == 200
            assert isinstance(r_ask.json().get("answer"), str)
            assert "4/0" in r_ask.json()["answer"]

            chat_rate_limiter.reset(fan_id)
    finally:
        await db_session.execute(delete(Match).where(Match.id == temp_id))
        await db_session.execute(delete(User).where(User.email == email))
        await db_session.commit()


def test_security_hygiene_no_secrets_or_unsafe_sql() -> None:
    """Static checks confirming .env is ignored, no real API keys exist, and no f-string SQL."""
    repo_root = Path(__file__).resolve().parents[2]

    gitignore = (repo_root / ".gitignore").read_text(encoding="utf-8")
    assert ".env" in gitignore and "!.env.example" in gitignore

    env_example = (repo_root / ".env.example").read_text(encoding="utf-8")
    assert "AIza" not in env_example
    # Gemini key must be blank in .env.example
    assert re.search(r"^GEMINI_API_KEY=\s*$", env_example, re.M)

    backend_app = repo_root / "backend" / "app"
    for py_file in backend_app.rglob("*.py"):
        src = py_file.read_text(encoding="utf-8")
        assert "AIza" not in src, f"Potential API key in {py_file}"
        # Block unsafe SQL formatting via text(f"...")
        assert not re.search(r'text\(\s*f["\']', src), f"Unsafe f-string SQL in {py_file}"


def test_asyncpg_url_normalization_for_managed_postgres() -> None:
    """Ensure Neon/Supabase SSL params translate cleanly for asyncpg without breaking local URLs."""
    from app.config import normalize_asyncpg_url

    # Neon URL with sslmode=require and channel_binding=require
    neon = "postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=require&channel_binding=require"
    assert (
        normalize_asyncpg_url(neon)
        == "postgresql+asyncpg://user:pass@ep-cool.neon.tech/neondb?ssl=require"
    )

    # Heroku/Render postgres:// scheme
    render = "postgres://user:pass@dpg-123.oregon-postgres.render.com/db?sslmode=verify-full"
    assert (
        normalize_asyncpg_url(render)
        == "postgresql+asyncpg://user:pass@dpg-123.oregon-postgres.render.com/db?ssl=require"
    )

    # Local Docker Postgres URL remains untouched
    local = "postgresql+asyncpg://krikbuzz:pass@localhost:5432/krikbuzz"
    assert normalize_asyncpg_url(local) == local

    # Explicit ssl= param takes precedence over sslmode=
    explicit = "postgresql://u:p@host/db?ssl=require&sslmode=prefer&channel_binding=require"
    assert normalize_asyncpg_url(explicit) == "postgresql+asyncpg://u:p@host/db?ssl=require"

    # sslmode=disable preserved
    disabled = "postgresql://u:p@localhost:5432/db?sslmode=disable"
    assert normalize_asyncpg_url(disabled) == "postgresql+asyncpg://u:p@localhost:5432/db?ssl=disable"
