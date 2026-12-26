"""Prediction bucket math, idempotent scoring, and live leaderboard queries."""

from datetime import timezone

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Ball, Prediction, User
from app.schemas import LeaderboardEntry, PredictionOut

BUCKET_ORDER: tuple[str, str, str] = ("0-5", "6-10", "11+")


def bucket_for_runs(total_runs: int) -> str:
    """Map actual total runs in an over (including all extras) to its bucket."""
    if total_runs <= 5:
        return "0-5"
    if total_runs <= 10:
        return "6-10"
    return "11+"


def score_prediction_bucket(predicted_bucket: str, actual_bucket: str) -> int:
    """Award 10 pts for exact bucket, 3 pts for adjacent bucket, 0 pts otherwise."""
    pred_idx = BUCKET_ORDER.index(predicted_bucket)
    actual_idx = BUCKET_ORDER.index(actual_bucket)
    diff = abs(pred_idx - actual_idx)
    if diff == 0:
        return 10
    if diff == 1:
        return 3
    return 0


def serialize_prediction(pred: Prediction, updated: bool = False) -> PredictionOut:
    created = pred.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return PredictionOut(
        id=pred.id,
        match_id=pred.match_id,
        user_id=pred.user_id,
        cycle=pred.cycle,
        innings=pred.innings,
        over=pred.over_number,
        bucket=pred.bucket,  # type: ignore[arg-type]
        actual_runs=pred.actual_runs,
        actual_bucket=pred.actual_bucket,  # type: ignore[arg-type]
        points_awarded=pred.points_awarded,
        scored=pred.scored,
        updated=updated,
        created_at=created.isoformat(),
    )


async def score_completed_over(
    session: AsyncSession,
    match_id: str,
    cycle: int,
    innings: int,
    over_number: int,
) -> tuple[int, int, str] | None:
    """Idempotently score all unscored predictions for one completed over.

    Caller must manage the enclosing transaction so ball storage and scoring commit
    atomically. Uses FOR UPDATE on unscored prediction rows to prevent double scoring.

    Returns (scored_count, actual_runs, actual_bucket) or None if no rows were scored.
    """
    # Lock only predictions that have NOT been scored yet
    pred_stmt = (
        select(Prediction)
        .where(
            Prediction.match_id == match_id,
            Prediction.cycle == cycle,
            Prediction.innings == innings,
            Prediction.over_number == over_number,
            Prediction.scored.is_(False),
        )
        .with_for_update()
    )
    unscored = list((await session.execute(pred_stmt)).scalars().all())
    if not unscored:
        return None

    # Calculate exact over total from persisted balls (includes wides, noballs, byes, legbyes)
    runs_stmt = select(func.coalesce(func.sum(Ball.total_runs), 0)).where(
        Ball.match_id == match_id,
        Ball.cycle == cycle,
        Ball.innings == innings,
        Ball.target_over == over_number,
    )
    actual_runs = int((await session.execute(runs_stmt)).scalar_one())
    actual_bucket = bucket_for_runs(actual_runs)

    for pred in unscored:
        pred.actual_runs = actual_runs
        pred.actual_bucket = actual_bucket
        pred.points_awarded = score_prediction_bucket(pred.bucket, actual_bucket)
        pred.scored = True

    await session.flush()
    return len(unscored), actual_runs, actual_bucket


async def build_leaderboard(session: AsyncSession, match_id: str) -> list[LeaderboardEntry]:
    """Compute public match leaderboard (never exposes unlocked user predictions)."""
    stmt = (
        select(
            User.id,
            User.name,
            func.coalesce(func.sum(Prediction.points_awarded), 0).label("points"),
            func.coalesce(
                func.sum(case((Prediction.points_awarded == 10, 1), else_=0)), 0
            ).label("exact_hits"),
            func.coalesce(
                func.sum(case((Prediction.points_awarded == 3, 1), else_=0)), 0
            ).label("adjacent_hits"),
            func.count(Prediction.id).label("total_predictions"),
        )
        .join(Prediction, Prediction.user_id == User.id)
        .where(Prediction.match_id == match_id, Prediction.scored.is_(True))
        .group_by(User.id, User.name)
        .order_by(
            func.coalesce(func.sum(Prediction.points_awarded), 0).desc(),
            func.coalesce(
                func.sum(case((Prediction.points_awarded == 10, 1), else_=0)), 0
            ).desc(),
            func.coalesce(
                func.sum(case((Prediction.points_awarded == 3, 1), else_=0)), 0
            ).desc(),
            User.name.asc(),
        )
    )
    rows = (await session.execute(stmt)).all()
    return [
        LeaderboardEntry(
            rank=idx + 1,
            user_id=row.id,
            name=row.name,
            points=int(row.points),
            exact_hits=int(row.exact_hits),
            adjacent_hits=int(row.adjacent_hits),
            total_predictions=int(row.total_predictions),
        )
        for idx, row in enumerate(rows)
    ]
