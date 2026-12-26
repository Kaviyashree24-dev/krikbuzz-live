"""Always-live demo match simulator with row-locked monotonic sequences.

Uses SELECT ... FOR UPDATE on the matches row so concurrent ticks (e.g.
background loop + admin manual step) can never issue duplicate seq numbers.
"""

import asyncio
import logging
import random
from dataclasses import dataclass
from typing import Awaitable, Callable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.cricket_math import (
    BALLS_PER_OVER,
    MAX_WICKETS,
    compute_innings_scoreboard,
    compute_result_text,
)
from app.database import AsyncSessionLocal
from app.models import Ball, Match
from app.predictions_service import score_completed_over

logger = logging.getLogger("krikbuzz.simulator")

TEAM_A_BATTERS = [
    "Rohan Deshmukh",
    "Ishaan Kulkarni",
    "Karan Malhotra",
    "Dev Patel",
    "Siddharth Nair",
    "Harsh Vardhan",
    "Pranav Joshi",
    "Arjun Shetty",
    "Nikhil Rao",
    "Varun Menon",
    "Kabir Sethi",
]

TEAM_B_BATTERS = [
    "Anirudh Gowda",
    "Tanmay Kapoor",
    "Yash Tiwari",
    "Rishabh Verma",
    "Mayank Chauhan",
    "Surya Prasad",
    "Deepak Iyer",
    "Gaurav Bhat",
    "Mohit Reddy",
    "Kunal Sinha",
    "Shreyas Jain",
]

TEAM_A_BOWLERS = ["Harsh Vardhan", "Varun Menon", "Kabir Sethi", "Nikhil Rao", "Arjun Shetty"]
TEAM_B_BOWLERS = ["Deepak Iyer", "Gaurav Bhat", "Mohit Reddy", "Kunal Sinha", "Shreyas Jain"]

WICKET_TYPES = ["caught", "bowled", "lbw", "runout"]

# Weighted delivery pool giving realistic, lively T5 cricket action
OUTCOME_WEIGHTS: list[tuple[str, int]] = [
    ("0", 20),
    ("1", 28),
    ("2", 12),
    ("3", 2),
    ("4", 15),
    ("6", 8),
    ("W", 6),
    ("WD", 4),
    ("NB", 2),
    ("B", 1),
    ("LB", 2),
]

# Optional lifecycle hooks for Phase 4 (WebSocket hub), Phase 5 (scoring), and Phase 6 (AI)
BallCallback = Callable[[Ball, Match, bool, int | None], Awaitable[None]]
MatchCallback = Callable[[Match], Awaitable[None]]
InningsEndCallback = Callable[[str, int, int], Awaitable[None]]
OverScoredCallback = Callable[[str, int, int, int, int, str], Awaitable[None]]

_ball_callbacks: list[BallCallback] = []
_match_callbacks: list[MatchCallback] = []
_innings_end_callbacks: list[InningsEndCallback] = []
_over_scored_callbacks: list[OverScoredCallback] = []


def register_ball_callback(cb: BallCallback) -> None:
    if cb not in _ball_callbacks:
        _ball_callbacks.append(cb)


def register_match_callback(cb: MatchCallback) -> None:
    if cb not in _match_callbacks:
        _match_callbacks.append(cb)


def register_innings_end_callback(cb: InningsEndCallback) -> None:
    if cb not in _innings_end_callbacks:
        _innings_end_callbacks.append(cb)


def register_over_scored_callback(cb: OverScoredCallback) -> None:
    if cb not in _over_scored_callbacks:
        _over_scored_callbacks.append(cb)


@dataclass
class DeliverySpec:
    is_legal: bool
    extra_type: str
    runs_off_bat: int
    extra_runs: int
    total_runs: int
    is_wicket: bool
    wicket_type: str | None
    event_label: str


def build_delivery_spec(
    outcome: str | None = None,
    extra_runs: int | None = None,
    wicket_type: str | None = None,
) -> DeliverySpec:
    """Translate an outcome code (or weighted random pick) into exact cricket fields."""
    if outcome is None:
        labels = [item[0] for item in OUTCOME_WEIGHTS]
        weights = [item[1] for item in OUTCOME_WEIGHTS]
        outcome = random.choices(labels, weights=weights, k=1)[0]

    code = outcome.upper()
    if code in ("0", "1", "2", "3", "4", "6"):
        runs = int(code)
        return DeliverySpec(
            is_legal=True,
            extra_type="none",
            runs_off_bat=runs,
            extra_runs=0,
            total_runs=runs,
            is_wicket=False,
            wicket_type=None,
            event_label=str(runs),
        )
    if code == "W":
        chosen_wicket = wicket_type or random.choice(WICKET_TYPES)
        return DeliverySpec(
            is_legal=True,
            extra_type="none",
            runs_off_bat=0,
            extra_runs=0,
            total_runs=0,
            is_wicket=True,
            wicket_type=chosen_wicket,
            event_label="W",
        )
    if code == "WD":
        ext = extra_runs if extra_runs is not None else 1
        return DeliverySpec(
            is_legal=False,
            extra_type="wide",
            runs_off_bat=0,
            extra_runs=ext,
            total_runs=ext,
            is_wicket=False,
            wicket_type=None,
            event_label="WD" if ext == 1 else f"{ext}WD",
        )
    if code == "NB":
        bat_r = 0 if extra_runs is None else max(0, extra_runs - 1)
        return DeliverySpec(
            is_legal=False,
            extra_type="noball",
            runs_off_bat=bat_r,
            extra_runs=1,
            total_runs=1 + bat_r,
            is_wicket=False,
            wicket_type=None,
            event_label="NB" if bat_r == 0 else f"NB+{bat_r}",
        )
    if code == "B":
        ext = extra_runs if extra_runs is not None else random.choices([1, 2, 4], [70, 20, 10])[0]
        return DeliverySpec(
            is_legal=True,
            extra_type="bye",
            runs_off_bat=0,
            extra_runs=ext,
            total_runs=ext,
            is_wicket=False,
            wicket_type=None,
            event_label=f"{ext}B",
        )
    if code == "LB":
        ext = extra_runs if extra_runs is not None else random.choices([1, 2, 4], [70, 20, 10])[0]
        return DeliverySpec(
            is_legal=True,
            extra_type="legbye",
            runs_off_bat=0,
            extra_runs=ext,
            total_runs=ext,
            is_wicket=False,
            wicket_type=None,
            event_label=f"{ext}LB",
        )
    raise ValueError(f"Unsupported outcome code: {outcome}")


async def _load_cycle_balls(session: AsyncSession, match_id: str, cycle: int) -> list[Ball]:
    res = await session.execute(
        select(Ball)
        .where(Ball.match_id == match_id, Ball.cycle == cycle)
        .order_by(Ball.seq.asc())
    )
    return list(res.scalars().all())


def _pick_players(innings: int, wickets: int, completed_overs: int, legal_balls: int) -> tuple[str, str]:
    """Select active batter and bowler deterministically from match state."""
    batters = TEAM_A_BATTERS if innings == 1 else TEAM_B_BATTERS
    bowlers = TEAM_B_BOWLERS if innings == 1 else TEAM_A_BOWLERS
    # Simple crease rotation: striker alternates on odd deliveries while wicket count advances batter.
    on_strike_idx = min(wickets + (legal_balls % 2 if wickets < MAX_WICKETS - 1 else 0), len(batters) - 1)
    batter = batters[on_strike_idx]
    bowler = bowlers[completed_overs % len(bowlers)]
    return batter, bowler


async def _notify_callbacks(
    ball: Ball | None,
    match: Match,
    over_completed: bool = False,
    completed_over_num: int | None = None,
    ended_innings: int | None = None,
    ended_cycle: int | None = None,
    scored_event: tuple[str, int, int, int, int, str] | None = None,
) -> None:
    if ball is not None:
        for cb in _ball_callbacks:
            try:
                await cb(ball, match, over_completed, completed_over_num)
            except Exception:
                logger.exception("Ball callback failed for seq=%s", ball.seq)
    for cb in _match_callbacks:
        try:
            await cb(match)
        except Exception:
            logger.exception("Match callback failed for match=%s", match.id)
    if scored_event is not None:
        for cb in _over_scored_callbacks:
            try:
                await cb(*scored_event)
            except Exception:
                logger.exception("Over-scored callback failed for match=%s", match.id)
    if ended_innings is not None and ended_cycle is not None:
        for cb in _innings_end_callbacks:
            try:
                await cb(match.id, ended_cycle, ended_innings)
            except Exception:
                logger.exception("Innings-end callback failed for match=%s", match.id)


async def step_match(
    session: AsyncSession,
    match_id: str,
    outcome: str | None = None,
    extra_runs: int | None = None,
    wicket_type: str | None = None,
    allow_auto_transition: bool = True,
    run_callbacks: bool = True,
) -> tuple[Match, Ball | None, str]:
    """Advance a match by one delivery inside a row-locked PostgreSQL transaction."""
    stmt = select(Match).where(Match.id == match_id).with_for_update()
    result = await session.execute(stmt)
    match = result.scalar_one_or_none()
    if match is None:
        raise LookupError(f"Match '{match_id}' not found.")

    # Auto-transition out of innings_break or completed cycle when stepping
    if match.status == "innings_break":
        if not allow_auto_transition:
            return match, None, "Match is currently in innings break."
        match.status = "live"
        match.current_innings = 2
        await session.commit()
        await session.refresh(match)
        if run_callbacks:
            await _notify_callbacks(None, match)
        return match, None, f"Second innings started! Target: {match.first_innings_target}"

    if match.status == "completed":
        if not allow_auto_transition:
            return match, None, "Match is completed."
        match.cycle += 1
        match.current_innings = 1
        match.first_innings_target = None
        match.result_text = None
        match.innings_1_summary = None
        match.innings_2_summary = None
        match.status = "live"
        await session.commit()
        await session.refresh(match)
        if run_callbacks:
            await _notify_callbacks(None, match)
        return match, None, f"New demo cycle #{match.cycle} started (seq continues at {match.last_seq})."

    cycle_balls = await _load_cycle_balls(session, match.id, match.cycle)
    current_innings = match.current_innings
    innings_balls = [b for b in cycle_balls if b.innings == current_innings]
    sb = compute_innings_scoreboard(
        match, current_innings, innings_balls, target=match.first_innings_target
    )

    # Guard against stepping an already-complete innings
    if sb.is_complete:
        ended_innings = current_innings
        ended_cycle = match.cycle
        if current_innings == 1:
            match.first_innings_target = sb.runs + 1
            match.current_innings = 2
            match.status = "innings_break"
            message = f"Innings 1 complete ({sb.runs}/{sb.wickets}). Target is {match.first_innings_target}."
        else:
            sb1 = compute_innings_scoreboard(
                match, 1, [b for b in cycle_balls if b.innings == 1]
            )
            match.result_text = compute_result_text(
                match.team_a, match.team_b, sb1.runs, sb.runs, sb.wickets
            )
            match.status = "completed"
            message = f"Match complete: {match.result_text}."
        await session.commit()
        await session.refresh(match)
        if run_callbacks:
            await _notify_callbacks(
                None, match, ended_innings=ended_innings, ended_cycle=ended_cycle
            )
        return match, None, message

    # Compute exact over/ball placement BEFORE updating legal count
    completed_overs = sb.legal_balls // BALLS_PER_OVER
    legal_in_over_before = sb.legal_balls % BALLS_PER_OVER
    spec = build_delivery_spec(outcome=outcome, extra_runs=extra_runs, wicket_type=wicket_type)

    over_number = completed_overs
    target_over = completed_overs + 1
    ball_in_over = legal_in_over_before + 1 if spec.is_legal else legal_in_over_before

    batter, bowler = _pick_players(
        innings=current_innings,
        wickets=sb.wickets,
        completed_overs=completed_overs,
        legal_balls=sb.legal_balls,
    )

    next_seq = match.last_seq + 1
    match.last_seq = next_seq

    ball = Ball(
        match_id=match.id,
        seq=next_seq,
        cycle=match.cycle,
        innings=current_innings,
        over_number=over_number,
        ball_in_over=ball_in_over,
        target_over=target_over,
        is_legal=spec.is_legal,
        extra_type=spec.extra_type,
        runs_off_bat=spec.runs_off_bat,
        extra_runs=spec.extra_runs,
        total_runs=spec.total_runs,
        is_wicket=spec.is_wicket,
        wicket_type=spec.wicket_type,
        batter=batter,
        bowler=bowler,
        event_label=spec.event_label,
    )
    session.add(ball)

    # Compute updated innings state after this delivery
    updated_innings_balls = innings_balls + [ball]
    updated_sb = compute_innings_scoreboard(
        match, current_innings, updated_innings_balls, target=match.first_innings_target
    )

    over_completed = spec.is_legal and (updated_sb.legal_balls % BALLS_PER_OVER == 0)
    completed_over_num = target_over if over_completed else None
    ended_innings: int | None = None
    ended_cycle: int | None = None

    message = f"Recorded ball seq={next_seq} ({ball.over_number}.{ball.ball_in_over}): {ball.event_label}"
    if updated_sb.is_complete:
        ended_innings = current_innings
        ended_cycle = match.cycle
        if current_innings == 1:
            match.first_innings_target = updated_sb.runs + 1
            match.current_innings = 2
            match.status = "innings_break"
            message = (
                f"Innings 1 finished ({updated_sb.runs}/{updated_sb.wickets}). "
                f"Target for {match.team_b}: {match.first_innings_target}."
            )
        else:
            inn1_balls = [b for b in cycle_balls if b.innings == 1]
            sb1 = compute_innings_scoreboard(match, 1, inn1_balls)
            match.result_text = compute_result_text(
                match.team_a, match.team_b, sb1.runs, updated_sb.runs, updated_sb.wickets
            )
            match.status = "completed"
            message = f"Match complete! {match.result_text}."

    scored_event: tuple[str, int, int, int, int, str] | None = None
    if over_completed or updated_sb.is_complete:
        # Flush the new delivery so SQL SUM(total_runs) includes it inside this transaction
        await session.flush()
        score_res = await score_completed_over(
            session=session,
            match_id=match.id,
            cycle=match.cycle,
            innings=current_innings,
            over_number=target_over,
        )
        if score_res is not None:
            _count, actual_runs, actual_bucket = score_res
            scored_event = (
                match.id,
                match.cycle,
                current_innings,
                target_over,
                actual_runs,
                actual_bucket,
            )

    await session.commit()
    await session.refresh(ball)
    await session.refresh(match)

    if run_callbacks:
        await _notify_callbacks(
            ball,
            match,
            over_completed=over_completed,
            completed_over_num=completed_over_num,
            ended_innings=ended_innings,
            ended_cycle=ended_cycle,
            scored_event=scored_event,
        )
    return match, ball, message


async def set_match_status(
    session: AsyncSession, match_id: str, new_status: str, run_callbacks: bool = True
) -> Match:
    stmt = select(Match).where(Match.id == match_id).with_for_update()
    match = (await session.execute(stmt)).scalar_one_or_none()
    if match is None:
        raise LookupError(f"Match '{match_id}' not found.")
    match.status = new_status
    await session.commit()
    await session.refresh(match)
    if run_callbacks:
        await _notify_callbacks(None, match)
    return match


async def reset_match_cycle(
    session: AsyncSession, match_id: str, run_callbacks: bool = True
) -> Match:
    """Start a fresh demo cycle while keeping seq strictly increasing (never resets seq)."""
    stmt = select(Match).where(Match.id == match_id).with_for_update()
    match = (await session.execute(stmt)).scalar_one_or_none()
    if match is None:
        raise LookupError(f"Match '{match_id}' not found.")
    match.cycle += 1
    match.current_innings = 1
    match.first_innings_target = None
    match.result_text = None
    match.innings_1_summary = None
    match.innings_2_summary = None
    match.status = "live"
    await session.commit()
    await session.refresh(match)
    if run_callbacks:
        await _notify_callbacks(None, match)
    return match


class DemoSimulatorLoop:
    """Background asyncio task keeping match 'demo' live (>=1 ball every 3s)."""

    def __init__(self) -> None:
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()

    def start(self) -> None:
        if self._task is not None and not self._task.done():
            return
        self._stop_event.clear()
        self._task = asyncio.create_task(self._run(), name="demo-match-simulator")

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

    async def _run(self) -> None:
        settings = get_settings()
        # Enforce at least one ball every 3 seconds as required by the specification.
        interval_sec = min(max(settings.simulator_interval_ms / 1000.0, 0.5), 3.0)
        break_sec = max(1.0, float(settings.innings_break_seconds))
        logger.info("Demo match simulator loop started (interval=%.2fs)", interval_sec)

        while not self._stop_event.is_set():
            sleep_for = interval_sec
            try:
                async with AsyncSessionLocal() as session:
                    match = await session.get(Match, "demo")
                    if match is not None and match.status != "paused":
                        updated_match, _ball, _msg = await step_match(session, "demo")
                        if updated_match.status in ("innings_break", "completed"):
                            sleep_for = break_sec
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Error in demo simulator loop; retrying after delay")
                sleep_for = interval_sec

            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=sleep_for)
            except asyncio.TimeoutError:
                continue


demo_simulator = DemoSimulatorLoop()
