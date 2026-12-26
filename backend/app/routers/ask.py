"""Grounded 'Ask the Match' endpoint backed strictly by stored PostgreSQL facts."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai_service import answer_match_question
from app.cricket_math import build_match_summary
from app.database import get_db
from app.models import Ball, Match
from app.schemas import AskRequest, AskResponse

router = APIRouter(prefix="/api/matches", tags=["ask"])


@router.post("/{match_id}/ask", response_model=AskResponse)
async def ask_the_match(
    match_id: str,
    payload: AskRequest,
    db: AsyncSession = Depends(get_db),
) -> AskResponse:
    """Answer questions strictly from computed PostgreSQL match statistics."""
    match = await db.get(Match, match_id)
    if match is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Match '{match_id}' not found.",
        )

    balls_stmt = (
        select(Ball)
        .where(Ball.match_id == match_id, Ball.cycle == match.cycle)
        .order_by(Ball.seq.asc())
    )
    cycle_balls = list((await db.execute(balls_stmt)).scalars().all())
    summary = build_match_summary(match, cycle_balls)

    answer, grounded, source, facts = await answer_match_question(payload.question, summary)
    return AskResponse(
        answer=answer,
        grounded=grounded,
        source=source,
        facts_used=facts,
    )
