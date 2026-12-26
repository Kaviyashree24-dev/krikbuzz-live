"""Pure cricket math, scoreboard calculation, and serialization helpers."""

from collections import defaultdict
from datetime import timezone
from typing import Iterable

from app.models import Ball, Match
from app.schemas import (
    BallOut,
    BatterStat,
    BowlerStat,
    FallOfWicket,
    InningsScoreboard,
    MatchOut,
    MatchSummaryOut,
    OverSummary,
)

MAX_WICKETS = 10
BALLS_PER_OVER = 6


def format_overs(legal_balls: int) -> str:
    """Convert legal ball count to standard cricket overs notation (e.g. 7 -> '1.1')."""
    overs = legal_balls // BALLS_PER_OVER
    rem = legal_balls % BALLS_PER_OVER
    return f"{overs}.{rem}"


def compute_run_rate(runs: int, legal_balls: int) -> float:
    """Compute exact run rate rounded to 2 decimal places (0.0 when no legal balls)."""
    if legal_balls <= 0:
        return 0.0
    return round(runs / (legal_balls / BALLS_PER_OVER), 2)


def compute_result_text(
    team_a: str,
    team_b: str,
    innings_1_runs: int,
    innings_2_runs: int,
    innings_2_wickets: int,
) -> str:
    """Determine winner or tie after both innings finish (or target is chased)."""
    if innings_2_runs > innings_1_runs:
        wickets_left = max(0, MAX_WICKETS - innings_2_wickets)
        noun = "wicket" if wickets_left == 1 else "wickets"
        return f"{team_b} won by {wickets_left} {noun}"
    if innings_2_runs == innings_1_runs:
        return "Match Tied!"
    margin = innings_1_runs - innings_2_runs
    noun = "run" if margin == 1 else "runs"
    return f"{team_a} won by {margin} {noun}"


def serialize_ball(ball: Ball) -> BallOut:
    """Convert ORM Ball to exact contract BallOut schema."""
    created = ball.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return BallOut(
        type="ball",
        id=ball.id,
        match_id=ball.match_id,
        seq=ball.seq,
        cycle=ball.cycle,
        innings=ball.innings,
        over_number=ball.over_number,
        ball_in_over=ball.ball_in_over,
        target_over=ball.target_over,
        over_display=f"{ball.over_number}.{ball.ball_in_over}",
        is_legal=ball.is_legal,
        extra_type=ball.extra_type,
        runs_off_bat=ball.runs_off_bat,
        extra_runs=ball.extra_runs,
        total_runs=ball.total_runs,
        is_wicket=ball.is_wicket,
        wicket_type=ball.wicket_type,
        batter=ball.batter,
        bowler=ball.bowler,
        event_label=ball.event_label,
        commentary=ball.commentary,
        commentary_source=ball.commentary_source,
        created_at=created.isoformat(),
    )


def compute_innings_scoreboard(
    match: Match,
    innings: int,
    balls: Iterable[Ball],
    target: int | None = None,
) -> InningsScoreboard:
    """Calculate exact scoreboard totals from stored deliveries for one innings."""
    batting_team = match.team_a if innings == 1 else match.team_b
    batting_short = match.team_a_short if innings == 1 else match.team_b_short
    bowling_team = match.team_b if innings == 1 else match.team_a
    bowling_short = match.team_b_short if innings == 1 else match.team_a_short

    runs = 0
    wickets = 0
    legal_balls = 0
    extras = {"wides": 0, "noballs": 0, "byes": 0, "legbyes": 0}

    for b in balls:
        runs += b.total_runs
        if b.is_wicket:
            wickets += 1
        if b.is_legal:
            legal_balls += 1
        if b.extra_type == "wide":
            extras["wides"] += b.extra_runs
        elif b.extra_type == "noball":
            extras["noballs"] += b.extra_runs
        elif b.extra_type == "bye":
            extras["byes"] += b.extra_runs
        elif b.extra_type == "legbye":
            extras["legbyes"] += b.extra_runs

    extras_total = sum(extras.values())
    chased = innings == 2 and target is not None and runs >= target
    is_complete = (
        legal_balls >= match.max_overs * BALLS_PER_OVER
        or wickets >= MAX_WICKETS
        or chased
    )

    return InningsScoreboard(
        innings=innings,
        batting_team=batting_team,
        batting_short=batting_short,
        bowling_team=bowling_team,
        bowling_short=bowling_short,
        runs=runs,
        wickets=wickets,
        legal_balls=legal_balls,
        overs_display=format_overs(legal_balls),
        run_rate=compute_run_rate(runs, legal_balls),
        extras_total=extras_total,
        extras_breakdown=extras,
        is_complete=is_complete,
    )


def compute_batting_card(balls: Iterable[Ball]) -> list[BatterStat]:
    """Compute batting statistics strictly from stored deliveries."""
    stats: dict[str, dict] = {}
    for b in balls:
        entry = stats.setdefault(
            b.batter,
            {
                "runs": 0,
                "balls": 0,
                "fours": 0,
                "sixes": 0,
                "is_out": False,
                "dismissal": None,
            },
        )
        # Wides do not count as balls faced; normal, bye, legbye, noball do.
        if b.extra_type != "wide":
            entry["balls"] += 1
        if b.runs_off_bat:
            entry["runs"] += b.runs_off_bat
            if b.runs_off_bat == 4:
                entry["fours"] += 1
            elif b.runs_off_bat == 6:
                entry["sixes"] += 1
        if b.is_wicket:
            entry["is_out"] = True
            w_type = b.wicket_type or "out"
            entry["dismissal"] = (
                f"run out" if w_type == "runout" else f"{w_type} b {b.bowler}"
            )

    cards: list[BatterStat] = []
    for name, s in stats.items():
        sr = round((s["runs"] / s["balls"]) * 100, 1) if s["balls"] > 0 else 0.0
        cards.append(
            BatterStat(
                name=name,
                runs=s["runs"],
                balls=s["balls"],
                fours=s["fours"],
                sixes=s["sixes"],
                strike_rate=sr,
                is_out=s["is_out"],
                dismissal=s["dismissal"],
            )
        )
    return cards


def compute_bowling_card(balls: Iterable[Ball]) -> list[BowlerStat]:
    """Compute bowling statistics (byes & leg-byes are NOT charged to bowlers)."""
    stats: dict[str, dict] = {}
    for b in balls:
        entry = stats.setdefault(
            b.bowler,
            {
                "legal_balls": 0,
                "runs_conceded": 0,
                "wickets": 0,
                "wides": 0,
                "noballs": 0,
            },
        )
        if b.is_legal:
            entry["legal_balls"] += 1
        # Byes and leg-byes are excluded from bowler runs conceded under cricket laws.
        if b.extra_type in ("bye", "legbye"):
            pass
        else:
            entry["runs_conceded"] += b.total_runs
        if b.extra_type == "wide":
            entry["wides"] += 1
        elif b.extra_type == "noball":
            entry["noballs"] += 1
        if b.is_wicket and b.wicket_type != "runout":
            entry["wickets"] += 1

    cards: list[BowlerStat] = []
    for name, s in stats.items():
        econ = compute_run_rate(s["runs_conceded"], s["legal_balls"])
        cards.append(
            BowlerStat(
                name=name,
                legal_balls=s["legal_balls"],
                overs_display=format_overs(s["legal_balls"]),
                runs_conceded=s["runs_conceded"],
                wickets=s["wickets"],
                wides=s["wides"],
                noballs=s["noballs"],
                economy=econ,
            )
        )
    return cards


def compute_over_summaries(balls: Iterable[Ball]) -> list[OverSummary]:
    """Group balls by (innings, target_over) for prediction checks and over timelines."""
    grouped: dict[tuple[int, int], list[Ball]] = defaultdict(list)
    for b in balls:
        grouped[(b.innings, b.target_over)].append(b)

    summaries: list[OverSummary] = []
    for (innings, over_num) in sorted(grouped.keys()):
        over_balls = grouped[(innings, over_num)]
        legal_count = sum(1 for x in over_balls if x.is_legal)
        summaries.append(
            OverSummary(
                innings=innings,
                over=over_num,
                runs=sum(x.total_runs for x in over_balls),
                wickets=sum(1 for x in over_balls if x.is_wicket),
                legal_balls=legal_count,
                is_complete=legal_count >= BALLS_PER_OVER,
                events=[x.event_label for x in over_balls],
            )
        )
    return summaries


def compute_current_open_over(
    balls_in_current_innings: list[Ball],
    max_overs: int,
) -> int:
    """Return the earliest 1-indexed over that has NOT started yet in this innings.

    If over N has at least one ball (even a wide/no-ball), it is locked and N+1 is open.
    Returns max_overs + 1 when all overs in the innings have already started.
    """
    if not balls_in_current_innings:
        return 1
    max_started = max(b.target_over for b in balls_in_current_innings)
    return min(max_started + 1, max_overs + 1)


def is_over_started(
    match: Match,
    innings: int,
    over_number: int,
    balls_for_innings: list[Ball],
) -> bool:
    """Check whether predictions for (innings, over_number) are locked."""
    if match.current_innings > innings:
        return True
    if match.current_innings == innings:
        return any(b.target_over >= over_number for b in balls_for_innings)
    return False


def serialize_match(match: Match, cycle_balls: list[Ball]) -> MatchOut:
    """Serialize match metadata plus live innings scoreboards."""
    inn1_balls = [b for b in cycle_balls if b.innings == 1]
    inn2_balls = [b for b in cycle_balls if b.innings == 2]
    sb1 = compute_innings_scoreboard(match, 1, inn1_balls)
    target = match.first_innings_target or (sb1.runs + 1 if sb1.is_complete else None)
    sb2 = compute_innings_scoreboard(match, 2, inn2_balls, target=target)
    active_sb = sb1 if match.current_innings == 1 else sb2

    updated = match.updated_at
    if updated.tzinfo is None:
        updated = updated.replace(tzinfo=timezone.utc)

    return MatchOut(
        id=match.id,
        title=match.title,
        team_a=match.team_a,
        team_b=match.team_b,
        team_a_short=match.team_a_short,
        team_b_short=match.team_b_short,
        venue=match.venue,
        max_overs=match.max_overs,
        cycle=match.cycle,
        current_innings=match.current_innings,
        status=match.status,
        is_demo=match.is_demo,
        demo_label="SIMULATED DEMO MATCH" if match.is_demo else "OFFICIAL",
        last_seq=match.last_seq,
        first_innings_target=match.first_innings_target,
        result_text=match.result_text,
        innings_1_summary=match.innings_1_summary,
        innings_2_summary=match.innings_2_summary,
        sim_interval_ms=match.sim_interval_ms,
        score=active_sb,
        innings_scores=[sb1, sb2],
        updated_at=updated.isoformat(),
    )


def build_match_summary(match: Match, cycle_balls: list[Ball]) -> MatchSummaryOut:
    """Assemble full match summary including batting/bowling cards and leaders."""
    inn1_balls = [b for b in cycle_balls if b.innings == 1]
    inn2_balls = [b for b in cycle_balls if b.innings == 2]
    sb1 = compute_innings_scoreboard(match, 1, inn1_balls)
    target = match.first_innings_target or (sb1.runs + 1 if sb1.is_complete else None)
    sb2 = compute_innings_scoreboard(match, 2, inn2_balls, target=target)

    bat1 = compute_batting_card(inn1_balls)
    bowl1 = compute_bowling_card(inn1_balls)
    bat2 = compute_batting_card(inn2_balls)
    bowl2 = compute_bowling_card(inn2_balls)

    all_batters = bat1 + bat2
    all_bowlers = bowl1 + bowl2
    top_scorer = max(all_batters, key=lambda x: (x.runs, x.strike_rate), default=None)
    top_wicket_taker = max(
        all_bowlers, key=lambda x: (x.wickets, -x.runs_conceded), default=None
    )

    required_runs: int | None = None
    balls_remaining: int | None = None
    required_run_rate: float | None = None
    if match.current_innings == 2 and target is not None:
        required_runs = max(0, target - sb2.runs)
        balls_remaining = max(0, match.max_overs * BALLS_PER_OVER - sb2.legal_balls)
        required_run_rate = compute_run_rate(required_runs, balls_remaining)

    active_balls = inn1_balls if match.current_innings == 1 else inn2_balls
    recent = [serialize_ball(b) for b in sorted(cycle_balls, key=lambda x: x.seq, reverse=True)[:18]]

    def _fow(balls_list: list[Ball]) -> list[FallOfWicket]:
        score = 0
        wkts = 0
        items: list[FallOfWicket] = []
        for b in balls_list:
            score += b.total_runs
            if b.is_wicket:
                wkts += 1
                w_type = b.wicket_type or "out"
                dismissal = "run out" if w_type == "runout" else f"{w_type} b {b.bowler}"
                items.append(
                    FallOfWicket(
                        wicket_number=wkts,
                        score=score,
                        overs_display=f"{b.over_number}.{b.ball_in_over}",
                        batter=b.batter,
                        dismissal=dismissal,
                    )
                )
        return items

    return MatchSummaryOut(
        match=serialize_match(match, cycle_balls),
        innings_1=sb1,
        innings_2=sb2,
        required_runs=required_runs,
        balls_remaining=balls_remaining,
        required_run_rate=required_run_rate,
        current_open_over=compute_current_open_over(active_balls, match.max_overs),
        batting_card_1=bat1,
        bowling_card_1=bowl1,
        batting_card_2=bat2,
        bowling_card_2=bowl2,
        fall_of_wickets_1=_fow(inn1_balls),
        fall_of_wickets_2=_fow(inn2_balls),
        recent_balls=recent,
        over_summaries=compute_over_summaries(cycle_balls),
        top_scorer=top_scorer,
        top_wicket_taker=top_wicket_taker,
    )
