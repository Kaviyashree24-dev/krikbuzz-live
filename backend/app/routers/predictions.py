"""Over predictions and live leaderboard endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.cricket_math import compute_current_open_over, is_over_started
from app.database import get_db
from app.models import Ball, Match, Prediction, User
from app.predictions_service import build_leaderboard, serialize_prediction
from app.schemas import (
    LeaderboardResponse,
    PredictionCreateRequest,
    PredictionOut,
    PredictionsMeResponse,
)
from app.security import get_current_user

router = APIRouter(prefix="/api/matches", tags=["predictions"])


@router.post("/{match_id}/predictions", response_model=PredictionOut)
async def submit_prediction(
    match_id: str,
    payload: PredictionCreateRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PredictionOut:
    """Create or update the authenticated user's prediction for an unstarted over.

    Uses SELECT ... FOR UPDATE on the match row so a prediction racing with the
    first delivery of an over is strictly locked and never accepted late.
    """
    match_stmt = select(Match).where(Match.id == match_id).with_for_update()
    match = (await db.execute(match_stmt)).scalar_one_or_none()
    if match is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Match '{match_id}' not found.",
        )

    if payload.over > match.max_overs:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Over must be between 1 and {match.max_overs} for this match.",
        )

    if match.status == "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Predictions are closed because this match cycle has completed.",
        )

    balls_stmt = (
        select(Ball)
        .where(
            Ball.match_id == match_id,
            Ball.cycle == match.cycle,
            Ball.innings == payload.innings,
        )
        .order_by(Ball.seq.asc())
    )
    balls_for_innings = list((await db.execute(balls_stmt)).scalars().all())

    # Reject any submission or modification once the target over has started.
    if is_over_started(match, payload.innings, payload.over, balls_for_innings):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Predictions for innings {payload.innings} over {payload.over} are locked because the over has already started.",
        )

    existing_stmt = (
        select(Prediction)
        .where(
            Prediction.match_id == match_id,
            Prediction.user_id == current_user.id,
            Prediction.cycle == match.cycle,
            Prediction.innings == payload.innings,
            Prediction.over_number == payload.over,
        )
        .with_for_update()
    )
    existing = (await db.execute(existing_stmt)).scalar_one_or_none()

    if existing is not None:
        if existing.scored:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This prediction has already been scored and cannot be modified.",
            )
        existing.bucket = payload.bucket
        await db.commit()
        await db.refresh(existing)
        response.status_code = status.HTTP_200_OK
        return serialize_prediction(existing, updated=True)

    pred = Prediction(
        match_id=match_id,
        user_id=current_user.id,
        cycle=match.cycle,
        innings=payload.innings,
        over_number=payload.over,
        bucket=payload.bucket,
    )
    db.add(pred)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already submitted a prediction for this over.",
        ) from exc

    await db.refresh(pred)
    response.status_code = status.HTTP_201_CREATED
    return serialize_prediction(pred, updated=False)


@router.get("/{match_id}/predictions/me", response_model=PredictionsMeResponse)
async def get_my_predictions(
    match_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PredictionsMeResponse:
    """Return ONLY the authenticated user's predictions (never another user's)."""
    match = await db.get(Match, match_id)
    if match is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Match '{match_id}' not found.",
        )

    inn_balls_stmt = (
        select(Ball)
        .where(
            Ball.match_id == match_id,
            Ball.cycle == match.cycle,
            Ball.innings == match.current_innings,
        )
        .order_by(Ball.seq.asc())
    )
    inn_balls = list((await db.execute(inn_balls_stmt)).scalars().all())
    current_open_over = compute_current_open_over(inn_balls, match.max_overs)

    pred_stmt = (
        select(Prediction)
        .where(
            Prediction.match_id == match_id,
            Prediction.user_id == current_user.id,
        )
        .order_by(Prediction.created_at.desc())
        .limit(30)
    )
    preds = list((await db.execute(pred_stmt)).scalars().all())

    return PredictionsMeResponse(
        predictions=[serialize_prediction(p) for p in preds],
        current_open_over=current_open_over,
        current_innings=match.current_innings,
        cycle=match.cycle,
    )


@router.get("/{match_id}/leaderboard", response_model=LeaderboardResponse)
async def get_match_leaderboard(
    match_id: str,
    db: AsyncSession = Depends(get_db),
) -> LeaderboardResponse:
    """Return public aggregated leaderboard (scored predictions only)."""
    match = await db.get(Match, match_id)
    if match is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Match '{match_id}' not found.",
        )
    entries = await build_leaderboard(db, match_id)
    return LeaderboardResponse(leaderboard=entries)
