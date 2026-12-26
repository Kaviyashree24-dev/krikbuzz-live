"""Automated tests for Phase 3: Cricket Engine, Demo Simulator, and Live Feed API."""

import asyncio
import uuid

import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.cricket_math import compute_result_text, compute_run_rate, format_overs
from app.models import Match
from app.simulator import reset_match_cycle, step_match


@pytest_asyncio.fixture
async def temp_match_id(db_session: AsyncSession):
    """Create an isolated 1-over or 5-over test match and delete it after the test."""
    match_id = f"test-{uuid.uuid4().hex[:8]}"
    match = Match(
        id=match_id,
        title="Test Alpha vs Test Beta (Simulated Demo)",
        team_a="Test Alpha",
        team_b="Test Beta",
        team_a_short="ALP",
        team_b_short="BET",
        venue="Test Ground",
        max_overs=5,
        cycle=1,
        current_innings=1,
        status="live",
        is_demo=True,
        last_seq=0,
        sim_interval_ms=2500,
    )
    db_session.add(match)
    await db_session.commit()
    try:
        yield match_id
    finally:
        await db_session.execute(delete(Match).where(Match.id == match_id))
        await db_session.commit()


async def _login(client: AsyncClient, email: str, password: str) -> str:
    resp = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return resp.json()["token"]


def test_cricket_math_pure_helpers() -> None:
    assert format_overs(0) == "0.0"
    assert format_overs(5) == "0.5"
    assert format_overs(6) == "1.0"
    assert format_overs(11) == "1.5"
    assert format_overs(30) == "5.0"

    assert compute_run_rate(0, 0) == 0.0
    assert compute_run_rate(12, 6) == 12.0
    assert compute_run_rate(7, 3) == 14.0

    assert compute_result_text("Team A", "Team B", 50, 51, 3) == "Team B won by 7 wickets"
    assert compute_result_text("Team A", "Team B", 50, 50, 4) == "Match Tied!"
    assert compute_result_text("Team A", "Team B", 50, 45, 5) == "Team A won by 5 runs"
    assert compute_result_text("Team A", "Team B", 50, 49, 5) == "Team A won by 1 run"
    assert compute_result_text("Team A", "Team B", 50, 51, 9) == "Team B won by 1 wicket"


async def test_matches_endpoint_identifies_demo(client: AsyncClient) -> None:
    resp = await client.get("/api/matches")
    assert resp.status_code == 200
    matches = resp.json()["matches"]
    demo = next((m for m in matches if m["id"] == "demo"), None)
    assert demo is not None
    assert demo["is_demo"] is True
    assert "DEMO" in demo["demo_label"].upper()
    assert demo["max_overs"] == 5


async def test_simulate_rbac_admin_only(
    client: AsyncClient, temp_match_id: str
) -> None:
    settings = get_settings()
    fan_token = await _login(client, settings.seed_fan_email, settings.seed_fan_password)
    admin_token = await _login(client, settings.seed_admin_email, settings.seed_admin_password)

    # Unauthenticated -> 401
    unauth = await client.post(
        f"/api/matches/{temp_match_id}/simulate", json={"action": "step"}
    )
    assert unauth.status_code == 401

    # Fan -> 403
    as_fan = await client.post(
        f"/api/matches/{temp_match_id}/simulate",
        json={"action": "step"},
        headers={"Authorization": f"Bearer {fan_token}"},
    )
    assert as_fan.status_code == 403

    # Admin -> 200 (step, pause, resume, reset)
    step = await client.post(
        f"/api/matches/{temp_match_id}/simulate",
        json={"action": "step", "outcome": "4"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert step.status_code == 200
    assert step.json()["ball"]["event_label"] == "4"
    assert step.json()["ball"]["seq"] == 1

    pause = await client.post(
        f"/api/matches/{temp_match_id}/simulate",
        json={"action": "pause"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert pause.status_code == 200
    assert pause.json()["match"]["status"] == "paused"

    resume = await client.post(
        f"/api/matches/{temp_match_id}/simulate",
        json={"action": "resume"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert resume.status_code == 200
    assert resume.json()["match"]["status"] == "live"


async def test_legal_illegal_extras_and_scorecard_rules(
    client: AsyncClient, temp_match_id: str
) -> None:
    """Verify wides, no-balls, byes, leg-byes, wickets, and runout bowling attribution."""
    settings = get_settings()
    admin_token = await _login(client, settings.seed_admin_email, settings.seed_admin_password)
    headers = {"Authorization": f"Bearer {admin_token}"}

    sequence = [
        {"action": "step", "outcome": "4"},                                  # legal 0.1 -> 4 runs (bat=4, bowler=4)
        {"action": "step", "outcome": "WD", "extra_runs": 1},                # illegal -> 1 wide (bowler=1)
        {"action": "step", "outcome": "NB", "extra_runs": 3},                # illegal -> 1 NB + 2 bat (total=3, bowler=3)
        {"action": "step", "outcome": "B", "extra_runs": 2},                 # legal 0.2 -> 2 byes (bowler=0)
        {"action": "step", "outcome": "LB", "extra_runs": 1},                # legal 0.3 -> 1 legbye (bowler=0)
        {"action": "step", "outcome": "W", "wicket_type": "bowled"},         # legal 0.4 -> wicket (bowler gets W)
        {"action": "step", "outcome": "W", "wicket_type": "runout"},         # legal 0.5 -> runout (NOT bowler W)
        {"action": "step", "outcome": "6"},                                  # legal 0.6 -> over 1 complete!
    ]

    seqs = []
    for req in sequence:
        r = await client.post(f"/api/matches/{temp_match_id}/simulate", json=req, headers=headers)
        assert r.status_code == 200, r.text
        seqs.append(r.json()["ball"]["seq"])

    assert seqs == [1, 2, 3, 4, 5, 6, 7, 8]

    summary = (await client.get(f"/api/matches/{temp_match_id}/summary")).json()
    inn1 = summary["innings_1"]
    assert inn1["runs"] == 17  # 4 + 1 + 3 + 2 + 1 + 0 + 0 + 6
    assert inn1["wickets"] == 2
    assert inn1["legal_balls"] == 6
    assert inn1["overs_display"] == "1.0"
    assert inn1["run_rate"] == 17.0
    assert inn1["extras_total"] == 5  # 1 wide + 1 noball + 2 byes + 1 legbye
    assert inn1["extras_breakdown"] == {"wides": 1, "noballs": 1, "byes": 2, "legbyes": 1}

    bowler = summary["bowling_card_1"][0]
    assert bowler["legal_balls"] == 6
    assert bowler["overs_display"] == "1.0"
    assert bowler["runs_conceded"] == 14  # excludes 2 byes + 1 legbye
    assert bowler["wides"] == 1
    assert bowler["noballs"] == 1
    assert bowler["wickets"] == 1  # bowled counts, runout does NOT

    # Verify /balls?since= replay filtering and strict ascending order
    missed = (await client.get(f"/api/matches/{temp_match_id}/balls?since=5")).json()["balls"]
    assert [b["seq"] for b in missed] == [6, 7, 8]
    assert missed[-1]["over_display"] == "0.6"


async def test_innings_transition_chase_and_continuous_cycle_loop(
    db_session: AsyncSession, client: AsyncClient, temp_match_id: str
) -> None:
    """Use a 1-over match to verify innings 1 -> break -> chase win -> cycle 2 with monotonic seq."""
    match = await db_session.get(Match, temp_match_id)
    assert match is not None
    match.max_overs = 1
    await db_session.commit()

    # Bowl 6 legal balls in innings 1: 4, 2, 1, 0, 1, 4 = 12 runs (target = 13)
    for out in ["4", "2", "1", "0", "1", "4"]:
        m, b, _ = await step_match(db_session, temp_match_id, outcome=out, run_callbacks=False)
        assert b is not None

    assert m.status == "innings_break"
    assert m.current_innings == 2
    assert m.first_innings_target == 13
    assert m.last_seq == 6

    # Transition from break to live innings 2
    m, b, _ = await step_match(db_session, temp_match_id, run_callbacks=False)
    assert b is None
    assert m.status == "live"
    assert m.current_innings == 2

    # Team B chases 13 with three balls: 6, 6, 1
    await step_match(db_session, temp_match_id, outcome="6", run_callbacks=False)
    await step_match(db_session, temp_match_id, outcome="6", run_callbacks=False)
    m, b, _ = await step_match(db_session, temp_match_id, outcome="1", run_callbacks=False)
    assert b is not None
    assert m.status == "completed"
    assert m.result_text == "Test Beta won by 10 wickets"
    assert m.last_seq == 9

    # Next tick restarts cycle 2 cleanly with monotonic seq preserved!
    m, b, _ = await step_match(db_session, temp_match_id, run_callbacks=False)
    assert b is None
    assert m.cycle == 2
    assert m.current_innings == 1
    assert m.status == "live"
    assert m.first_innings_target is None
    assert m.last_seq == 9

    # First ball of cycle 2 gets seq=10 (never resets to 1!)
    m, b, _ = await step_match(db_session, temp_match_id, outcome="2", run_callbacks=False)
    assert b is not None
    assert b.seq == 10
    assert b.cycle == 2

    # Replay from seq=8 sees ball 9 (cycle 1) and ball 10 (cycle 2) in strict order
    replay = (await client.get(f"/api/matches/{temp_match_id}/balls?since=8")).json()["balls"]
    assert [x["seq"] for x in replay] == [9, 10]


async def test_all_out_ends_innings_and_tie_result(
    db_session: AsyncSession, temp_match_id: str
) -> None:
    match = await db_session.get(Match, temp_match_id)
    assert match is not None
    match.max_overs = 5
    await db_session.commit()

    # Team A scores 6 then loses 10 wickets -> all out ends innings 1 early (target = 7)
    await step_match(db_session, temp_match_id, outcome="6", run_callbacks=False)
    for _ in range(10):
        m, _, _ = await step_match(db_session, temp_match_id, outcome="W", run_callbacks=False)
    assert m.status == "innings_break"
    assert m.first_innings_target == 7

    # Start innings 2, Team B scores 6 then loses 10 wickets -> Match Tied!
    await step_match(db_session, temp_match_id, run_callbacks=False)
    await step_match(db_session, temp_match_id, outcome="6", run_callbacks=False)
    for _ in range(10):
        m, _, _ = await step_match(db_session, temp_match_id, outcome="W", run_callbacks=False)
    assert m.status == "completed"
    assert m.result_text == "Match Tied!"


async def test_reset_preserves_monotonic_seq(
    db_session: AsyncSession, temp_match_id: str
) -> None:
    await step_match(db_session, temp_match_id, outcome="1", run_callbacks=False)
    await step_match(db_session, temp_match_id, outcome="2", run_callbacks=False)
    m = await reset_match_cycle(db_session, temp_match_id, run_callbacks=False)
    assert m.cycle == 2
    assert m.last_seq == 2
    _, next_ball, _ = await step_match(db_session, temp_match_id, outcome="4", run_callbacks=False)
    assert next_ball is not None and next_ball.seq == 3


async def test_concurrent_steps_produce_unique_sequences(temp_match_id: str) -> None:
    """Row-locked transactions prevent duplicate seq numbers even under parallel calls."""
    from sqlalchemy.ext.asyncio import AsyncSession as SA, async_sessionmaker, create_async_engine
    from sqlalchemy.pool import NullPool

    settings = get_settings()
    engine = create_async_engine(settings.normalized_database_url, poolclass=NullPool)
    maker = async_sessionmaker(bind=engine, class_=SA, expire_on_commit=False)

    async def worker() -> int:
        async with maker() as s:
            _, ball, _ = await step_match(s, temp_match_id, outcome="1", run_callbacks=False)
            assert ball is not None
            return ball.seq

    seqs = await asyncio.gather(*(worker() for _ in range(5)))
    await engine.dispose()
    assert sorted(seqs) == [1, 2, 3, 4, 5]
