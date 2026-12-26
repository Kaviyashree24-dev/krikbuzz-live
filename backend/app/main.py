"""FastAPI application entrypoint for Krikbuzz Live."""

import asyncio
import json
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app import ai_service
from app.config import get_settings
from app.cricket_math import (
    compute_batting_card,
    compute_bowling_card,
    compute_innings_scoreboard,
    serialize_ball,
    serialize_match,
)
from app.database import AsyncSessionLocal, check_db_connection, init_db
from app.models import Ball, Match
from app.predictions_service import build_leaderboard
from app.routers import ask, auth, chat, health, matches, predictions, ws
from app.seed import seed_demo_match, seed_users
from app.simulator import (
    demo_simulator,
    register_ball_callback,
    register_innings_end_callback,
    register_match_callback,
    register_over_scored_callback,
)
from app.ws_manager import ws_hub

logger = logging.getLogger("krikbuzz")
settings = get_settings()

# Retain strong references to background AI tasks so they are not GC'd mid-flight.
_bg_tasks: set[asyncio.Task] = set()


def _spawn_background(coro) -> None:
    task = asyncio.create_task(coro)
    _bg_tasks.add(task)
    task.add_done_callback(_bg_tasks.discard)


async def _generate_and_broadcast_commentary(ball_id: int, ball_payload: dict) -> None:
    """Generate 1-line AI commentary asynchronously without delaying the live feed."""
    try:
        commentary, source = await ai_service.generate_ball_commentary(ball_payload)
        async with AsyncSessionLocal() as session:
            ball_row = await session.get(Ball, ball_id)
            if ball_row is not None:
                ball_row.commentary = commentary
                ball_row.commentary_source = source
                await session.commit()
        await ws_hub.broadcast(
            ball_payload["match_id"],
            {
                "type": "commentary",
                "match_id": ball_payload["match_id"],
                "seq": ball_payload["seq"],
                "commentary": commentary,
                "source": source,
            },
        )
    except Exception:
        logger.exception("Background commentary generation failed for seq=%s", ball_payload.get("seq"))


async def _generate_and_broadcast_innings_summary(
    match_id: str, cycle: int, innings: int
) -> None:
    """Generate and persist 3 grounded highlights when an innings concludes (G2)."""
    try:
        async with AsyncSessionLocal() as session:
            match = await session.get(Match, match_id)
            if match is None or match.cycle != cycle:
                return
            res = await session.execute(
                select(Ball)
                .where(
                    Ball.match_id == match_id,
                    Ball.cycle == cycle,
                    Ball.innings == innings,
                )
                .order_by(Ball.seq.asc())
            )
            inn_balls = list(res.scalars().all())
            sb = compute_innings_scoreboard(
                match, innings, inn_balls, target=match.first_innings_target
            )
            bat_card = [b.model_dump() for b in compute_batting_card(inn_balls)]
            bowl_card = [b.model_dump() for b in compute_bowling_card(inn_balls)]
            target = match.first_innings_target if innings == 1 else None

        highlights, source = await ai_service.generate_innings_highlights(
            innings=innings,
            team_name=sb.batting_team,
            scoreboard=sb.model_dump(),
            batting_card=bat_card,
            bowling_card=bowl_card,
            target=target,
        )

        serialized = json.dumps(highlights)
        async with AsyncSessionLocal() as session:
            match = await session.get(Match, match_id)
            if match is not None and match.cycle == cycle:
                if innings == 1:
                    match.innings_1_summary = serialized
                else:
                    match.innings_2_summary = serialized
                await session.commit()

        await ws_hub.broadcast(
            match_id,
            {
                "type": "innings_summary",
                "match_id": match_id,
                "cycle": cycle,
                "innings": innings,
                "batting_team": sb.batting_team,
                "highlights": highlights,
                "source": source,
            },
        )
    except Exception:
        logger.exception("Background innings summary failed for match=%s inn=%s", match_id, innings)


async def _broadcast_ball(
    ball: Ball,
    _match: Match,
    _over_completed: bool,
    _completed_over_num: int | None,
) -> None:
    """Push every newly stored ball immediately, then generate AI commentary asynchronously."""
    ball_payload = serialize_ball(ball).model_dump()
    await ws_hub.broadcast(ball.match_id, ball_payload)
    _spawn_background(_generate_and_broadcast_commentary(ball.id, ball_payload))


async def _broadcast_match_status(match: Match) -> None:
    """Push updated scoreboard/status snapshot after each delivery or state change."""
    async with AsyncSessionLocal() as session:
        res = await session.execute(
            select(Ball)
            .where(Ball.match_id == match.id, Ball.cycle == match.cycle)
            .order_by(Ball.seq.asc())
        )
        cycle_balls = list(res.scalars().all())
    payload = {
        "type": "match_status",
        "match": serialize_match(match, cycle_balls).model_dump(),
    }
    await ws_hub.broadcast(match.id, payload)


async def _broadcast_leaderboard_update(
    match_id: str,
    cycle: int,
    innings: int,
    over_number: int,
    actual_runs: int,
    actual_bucket: str,
) -> None:
    """Push live leaderboard and scored-over signal without leaking private picks."""
    async with AsyncSessionLocal() as session:
        entries = await build_leaderboard(session, match_id)
    await ws_hub.broadcast(
        match_id,
        {
            "type": "prediction_scored",
            "match_id": match_id,
            "cycle": cycle,
            "innings": innings,
            "over": over_number,
            "actual_runs": actual_runs,
            "actual_bucket": actual_bucket,
        },
    )
    await ws_hub.broadcast(
        match_id,
        {
            "type": "leaderboard",
            "match_id": match_id,
            "innings": innings,
            "over": over_number,
            "leaderboard": [e.model_dump() for e in entries],
        },
    )


async def _handle_innings_end(match_id: str, cycle: int, innings: int) -> None:
    """Schedule non-blocking 3-highlight AI innings summary generation."""
    _spawn_background(_generate_and_broadcast_innings_summary(match_id, cycle, innings))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize PostgreSQL tables, seed data, wire WS hub, AI workers, and simulator."""
    if settings.environment.lower() == "production" and (
        "change-in-production" in settings.jwt_secret
        or "change-this" in settings.jwt_secret
        or len(settings.jwt_secret) < 32
    ):
        logger.warning(
            "SECURITY WARNING: JWT_SECRET appears weak or default in production. "
            "Set a strong random secret via environment variable."
        )
    await check_db_connection()
    await init_db()
    async with AsyncSessionLocal() as session:
        await seed_demo_match(session)
        await seed_users(session)
    register_ball_callback(_broadcast_ball)
    register_match_callback(_broadcast_match_status)
    register_over_scored_callback(_broadcast_leaderboard_update)
    register_innings_end_callback(_handle_innings_end)
    if settings.simulator_enabled:
        demo_simulator.start()
    logger.info("Krikbuzz Live startup complete (PostgreSQL, WS hub, AI workers & simulator ready).")
    try:
        yield
    finally:
        await demo_simulator.stop()
        for task in list(_bg_tasks):
            task.cancel()


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(matches.router)
app.include_router(predictions.router)
app.include_router(chat.router)
app.include_router(ask.router)
app.include_router(ws.router)
