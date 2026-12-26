"""Idempotent startup seeding for the demo match and configured accounts."""

import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Match, User
from app.security import hash_password

logger = logging.getLogger("krikbuzz.seed")


async def seed_demo_match(session: AsyncSession) -> Match:
    """Ensure the required 'demo' match exists in PostgreSQL."""
    settings = get_settings()
    match = await session.get(Match, "demo")
    if match is None:
        match = Match(
            id="demo",
            title="Mumbai Mavericks vs Bengaluru Strikers (Simulated Demo)",
            team_a="Mumbai Mavericks",
            team_b="Bengaluru Strikers",
            team_a_short="MUM",
            team_b_short="BLR",
            venue="Wankhede Stadium, Mumbai (Demo Simulation)",
            max_overs=settings.demo_match_max_overs,
            cycle=1,
            current_innings=1,
            status="live",
            is_demo=True,
            last_seq=0,
            sim_interval_ms=settings.simulator_interval_ms,
        )
        session.add(match)
        await session.commit()
        await session.refresh(match)
    return match


async def _upsert_seed_user(
    session: AsyncSession,
    email: str,
    password: str,
    name: str,
    role: str,
) -> None:
    """Create a seeded user if missing; never overwrite existing user passwords."""
    normalized_email = email.strip().lower()
    if not normalized_email or not password:
        return

    result = await session.execute(select(User).where(User.email == normalized_email))
    existing = result.scalar_one_or_none()
    if existing is not None:
        return

    user = User(
        email=normalized_email,
        name=name.strip() or ("Match Admin" if role == "admin" else "Demo Fan"),
        password_hash=hash_password(password),
        role=role,
    )
    session.add(user)
    await session.commit()
    logger.info("Seeded %s account for %s", role, normalized_email)


async def seed_users(session: AsyncSession) -> None:
    """Seed the admin account and optional demo fan account from environment variables."""
    settings = get_settings()
    await _upsert_seed_user(
        session=session,
        email=settings.seed_admin_email,
        password=settings.seed_admin_password,
        name=settings.seed_admin_name,
        role="admin",
    )
    if settings.seed_fan_email and settings.seed_fan_password:
        await _upsert_seed_user(
            session=session,
            email=settings.seed_fan_email,
            password=settings.seed_fan_password,
            name=settings.seed_fan_name,
            role="fan",
        )

