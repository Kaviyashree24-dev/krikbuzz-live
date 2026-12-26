"""Match, live ball feed, scoreboard summary, and admin simulator endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.cricket_math import build_match_summary, serialize_ball, serialize_match
from app.database import get_db
from app.models import Ball, Match, User
from app.schemas import (
    BallsResponse,
    MatchesResponse,
    MatchSummaryOut,
    SimulateRequest,
    SimulateResponse,
)
from app.security import require_admin
from app.simulator import reset_match_cycle, set_match_status, step_match

router = APIRouter(prefix="/api/matches", tags=["matches"])


async def _get_match_or_404(db: AsyncSession, match_id: str) -> Match:
    match = await db.get(Match, match_id)
    if match is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Match '{match_id}' not found.",
        )
    return match


async def _load_cycle_balls(db: AsyncSession, match: Match) -> list[Ball]:
    result = await db.execute(
        select(Ball)
        .where(Ball.match_id == match.id, Ball.cycle == match.cycle)
        .order_by(Ball.seq.asc())
    )
    return list(result.scalars().all())


@router.get("", response_model=MatchesResponse)
async def list_matches(db: AsyncSession = Depends(get_db)) -> MatchesResponse:
    """List all matches with live scoreboard summaries (always includes 'demo')."""
    matches = list((await db.execute(select(Match).order_by(Match.id.asc()))).scalars().all())
    payload = []
    for m in matches:
        cycle_balls = await _load_cycle_balls(db, m)
        payload.append(serialize_match(m, cycle_balls))
    return MatchesResponse(matches=payload)


@router.get("/{match_id}/balls", response_model=BallsResponse)
async def get_match_balls(
    match_id: str,
    since: int = Query(default=0, ge=0, description="Return deliveries with seq strictly greater than this value"),
    db: AsyncSession = Depends(get_db),
) -> BallsResponse:
    """Fetch every stored ball with seq > since in ascending sequence order."""
    await _get_match_or_404(db, match_id)
    result = await db.execute(
        select(Ball)
        .where(Ball.match_id == match_id, Ball.seq > since)
        .order_by(Ball.seq.asc())
    )
    balls = [serialize_ball(b) for b in result.scalars().all()]
    return BallsResponse(balls=balls)


@router.get("/{match_id}/summary", response_model=MatchSummaryOut)
async def get_match_summary(
    match_id: str,
    db: AsyncSession = Depends(get_db),
) -> MatchSummaryOut:
    """Return full scoreboard, batting/bowling cards, overs, and chase metrics."""
    match = await _get_match_or_404(db, match_id)
    cycle_balls = await _load_cycle_balls(db, match)
    return build_match_summary(match, cycle_balls)


@router.post("/{match_id}/simulate", response_model=SimulateResponse)
async def simulate_match_action(
    match_id: str,
    payload: SimulateRequest,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> SimulateResponse:
    """Admin-only simulator control (step, pause, resume, or reset cycle)."""
    await _get_match_or_404(db, match_id)

    try:
        if payload.action == "pause":
            match = await set_match_status(db, match_id, "paused")
            cycle_balls = await _load_cycle_balls(db, match)
            return SimulateResponse(
                action="pause",
                match=serialize_match(match, cycle_balls),
                ball=None,
                message="Simulator paused.",
            )

        if payload.action == "resume":
            match = await set_match_status(db, match_id, "live")
            cycle_balls = await _load_cycle_balls(db, match)
            return SimulateResponse(
                action="resume",
                match=serialize_match(match, cycle_balls),
                ball=None,
                message="Simulator resumed.",
            )

        if payload.action == "reset":
            match = await reset_match_cycle(db, match_id)
            cycle_balls = await _load_cycle_balls(db, match)
            return SimulateResponse(
                action="reset",
                match=serialize_match(match, cycle_balls),
                ball=None,
                message=f"Started new demo cycle #{match.cycle} (monotonic seq preserved at {match.last_seq}).",
            )

        # Default: step one delivery forward
        match, ball, message = await step_match(
            session=db,
            match_id=match_id,
            outcome=payload.outcome,
            extra_runs=payload.extra_runs,
            wicket_type=payload.wicket_type,
        )
        cycle_balls = await _load_cycle_balls(db, match)
        return SimulateResponse(
            action="step",
            match=serialize_match(match, cycle_balls),
            ball=serialize_ball(ball) if ball is not None else None,
            message=message,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except LookupError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
