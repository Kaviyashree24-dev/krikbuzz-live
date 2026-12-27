"""Shared pytest fixtures backed by real PostgreSQL with per-test cleanup."""

import os
import socket
import threading
import time
import uuid
from collections.abc import AsyncGenerator

import httpx
import pytest
import pytest_asyncio
import uvicorn
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.config import get_settings
from app.database import Base, get_db
from app.main import app
from app.models import Match, User
from app.seed import seed_demo_match, seed_users


def _get_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


@pytest.fixture(scope="session")
def live_server():
    """Single shared uvicorn server for all real HTTP/WebSocket tests in the session."""
    prev = os.environ.get("SIMULATOR_ENABLED")
    os.environ["SIMULATOR_ENABLED"] = "false"
    get_settings.cache_clear()

    port = _get_free_port()
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning", lifespan="on")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    base_http = f"http://127.0.0.1:{port}"
    base_ws = f"ws://127.0.0.1:{port}"

    deadline = time.monotonic() + 10.0
    while time.monotonic() < deadline:
        try:
            if httpx.get(f"{base_http}/api/health", timeout=1.0).status_code == 200:
                break
        except Exception:
            pass
        time.sleep(0.1)
    else:
        server.should_exit = True
        raise RuntimeError("Shared test uvicorn server did not start within 10s")

    yield {"http": base_http, "ws": base_ws, "port": port}

    server.should_exit = True
    thread.join(timeout=5.0)
    if prev is None:
        os.environ.pop("SIMULATOR_ENABLED", None)
    else:
        os.environ["SIMULATOR_ENABLED"] = prev
    get_settings.cache_clear()


@pytest_asyncio.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Yield an async PostgreSQL session using NullPool to avoid cross-loop issues."""
    settings = get_settings()
    test_engine = create_async_engine(settings.normalized_database_url, poolclass=NullPool)
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if conn.dialect.name == "postgresql":
            check_def = await conn.execute(
                text(
                    "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                    "WHERE conname = 'ck_balls_extra_type' AND conrelid = 'balls'::regclass"
                )
            )
            current_def = check_def.scalar_one_or_none() or ""
            if "legbye" not in current_def:
                await conn.execute(
                    text("ALTER TABLE balls DROP CONSTRAINT IF EXISTS ck_balls_extra_type")
                )
                await conn.execute(
                    text(
                        "ALTER TABLE balls ADD CONSTRAINT ck_balls_extra_type "
                        "CHECK (extra_type IN ('none', 'wide', 'noball', 'bye', 'legbye'))"
                    )
                )

    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    async with session_factory() as session:
        await seed_demo_match(session)
        await seed_users(session)
        yield session

    await test_engine.dispose()


@pytest_asyncio.fixture
async def client(
    live_server: dict, db_session: AsyncSession
) -> AsyncGenerator[AsyncClient, None]:
    """Async HTTP client bound to the real shared uvicorn server with test-user cleanup."""
    created_emails: list[str] = []

    async with AsyncClient(base_url=live_server["http"], timeout=10.0) as ac:
        ac.created_emails = created_emails  # type: ignore[attr-defined]
        yield ac

    if created_emails:
        await db_session.execute(delete(User).where(User.email.in_(created_emails)))
        await db_session.commit()


@pytest.fixture
def unique_email() -> str:
    return f"test-{uuid.uuid4().hex[:10]}@example.com"
