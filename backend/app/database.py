"""Async SQLAlchemy PostgreSQL engine, session factory, and schema helpers."""

from collections.abc import AsyncGenerator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.config import get_settings


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy ORM models."""


settings = get_settings()

engine: AsyncEngine = create_async_engine(
    settings.normalized_database_url,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=5,
    pool_recycle=300,
    future=True,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async PostgreSQL session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db() -> None:
    """Create all database tables and apply safe idempotent constraint upgrades."""
    from app import models  # noqa: F401 - registers ORM models with Base.metadata

    async with engine.begin() as conn:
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


async def check_db_connection() -> bool:
    """Verify PostgreSQL connectivity with a lightweight SELECT 1 query."""
    async with engine.connect() as conn:
        result = await conn.execute(text("SELECT 1"))
        return result.scalar() == 1
