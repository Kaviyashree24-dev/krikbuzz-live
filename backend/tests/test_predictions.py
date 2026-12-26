"""Automated tests for Phase 5: Over predictions, locking, scoring, privacy, and live leaderboard."""

import asyncio
import json
import time
import uuid

import httpx
import pytest_asyncio
import websockets
from httpx import AsyncClient
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Match, Prediction, User
from app.predictions_service import (
    bucket_for_runs,
    score_completed_over,
    score_prediction_bucket,
)
from app.simulator import step_match


@pytest_asyncio.fixture
async def temp_match(db_session: AsyncSession):
    match_id = f"pred-{uuid.uuid4().hex[:8]}"
    match = Match(
        id=match_id,
        title=f"Pred Test {match_id} (Simulated Demo)",
        team_a="Mumbai Mavericks",
        team_b="Bengaluru Strikers",
        team_a_short="MUM",
        team_b_short="BLR",
        venue="Test Stadium",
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


async def _signup_fan(client: AsyncClient, name: str) -> tuple[str, str, str]:
    email = f"fan-{uuid.uuid4().hex[:8]}@example.com"
    client.created_emails.append(email)  # type: ignore[attr-defined]
    r = await client.post(
        "/api/auth/signup",
        json={"email": email, "password": "FanPassword123!", "name": name},
    )
    assert r.status_code == 201
    return r.json()["token"], r.json()["user"]["id"], email


def test_bucket_and_scoring_math() -> None:
    assert bucket_for_runs(0) == "0-5"
    assert bucket_for_runs(5) == "0-5"
    assert bucket_for_runs(6) == "6-10"
    assert bucket_for_runs(10) == "6-10"
    assert bucket_for_runs(11) == "11+"
    assert bucket_for_runs(24) == "11+"

    assert score_prediction_bucket("0-5", "0-5") == 10
    assert score_prediction_bucket("6-10", "6-10") == 10
    assert score_prediction_bucket("11+", "11+") == 10
    assert score_prediction_bucket("0-5", "6-10") == 3
    assert score_prediction_bucket("6-10", "0-5") == 3
    assert score_prediction_bucket("6-10", "11+") == 3
    assert score_prediction_bucket("11+", "6-10") == 3
    assert score_prediction_bucket("0-5", "11+") == 0
    assert score_prediction_bucket("11+", "0-5") == 0


async def test_prediction_auth_validation_update_before_lock_and_lock_rejection(
    client: AsyncClient, db_session: AsyncSession, temp_match: str
) -> None:
    # Unauthenticated cannot submit or read personal predictions
    assert (
        await client.post(
            f"/api/matches/{temp_match}/predictions",
            json={"innings": 1, "over": 1, "bucket": "0-5"},
        )
    ).status_code == 401
    assert (await client.get(f"/api/matches/{temp_match}/predictions/me")).status_code == 401

    fan_token, fan_id, _ = await _signup_fan(client, "Priya Nair")
    headers = {"Authorization": f"Bearer {fan_token}"}

    # Invalid bucket -> 422
    bad_bucket = await client.post(
        f"/api/matches/{temp_match}/predictions",
        json={"innings": 1, "over": 1, "bucket": "20+"},
        headers=headers,
    )
    assert bad_bucket.status_code == 422

    # Over out of range -> 400
    bad_over = await client.post(
        f"/api/matches/{temp_match}/predictions",
        json={"innings": 1, "over": 9, "bucket": "6-10"},
        headers=headers,
    )
    assert bad_over.status_code == 400

    # First submission before over 1 starts -> 201 Created
    c1 = await client.post(
        f"/api/matches/{temp_match}/predictions",
        json={"innings": 1, "over": 1, "bucket": "0-5"},
        headers=headers,
    )
    assert c1.status_code == 201
    assert c1.json()["bucket"] == "0-5"
    assert c1.json()["updated"] is False

    # Updating BEFORE lock -> 200 OK, STILL exactly 1 row in PostgreSQL
    c2 = await client.post(
        f"/api/matches/{temp_match}/predictions",
        json={"innings": 1, "over": 1, "bucket": "6-10"},
        headers=headers,
    )
    assert c2.status_code == 200
    assert c2.json()["bucket"] == "6-10"
    assert c2.json()["updated"] is True

    count_stmt = select(func.count(Prediction.id)).where(
        Prediction.match_id == temp_match, Prediction.user_id == fan_id
    )
    assert int((await db_session.execute(count_stmt)).scalar_one()) == 1

    # Fan cannot bypass role protection to control simulator
    sim_attempt = await client.post(
        f"/api/matches/{temp_match}/simulate",
        json={"action": "step"},
        headers=headers,
    )
    assert sim_attempt.status_code == 403

    # Bowl a WIDE (first delivery of over 1) -> over 1 is now LOCKED!
    await step_match(db_session, temp_match, outcome="WD", extra_runs=1, run_callbacks=False)

    # Late modification -> 409 Conflict
    late_mod = await client.post(
        f"/api/matches/{temp_match}/predictions",
        json={"innings": 1, "over": 1, "bucket": "11+"},
        headers=headers,
    )
    assert late_mod.status_code == 409
    assert "locked" in late_mod.json()["detail"].lower()

    # Over 2 is still OPEN -> succeeds
    over2 = await client.post(
        f"/api/matches/{temp_match}/predictions",
        json={"innings": 1, "over": 2, "bucket": "11+"},
        headers=headers,
    )
    assert over2.status_code == 201


async def test_privacy_before_lock(
    client: AsyncClient, temp_match: str
) -> None:
    token_a, id_a, _ = await _signup_fan(client, "Fan Alpha")
    token_b, _, _ = await _signup_fan(client, "Fan Beta")

    r = await client.post(
        f"/api/matches/{temp_match}/predictions",
        json={"innings": 1, "over": 1, "bucket": "11+"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert r.status_code == 201

    # Fan B's /predictions/me must NOT contain Fan A's unlocked prediction
    b_me = (
        await client.get(
            f"/api/matches/{temp_match}/predictions/me",
            headers={"Authorization": f"Bearer {token_b}"},
        )
    ).json()["predictions"]
    assert b_me == []

    # Public leaderboard must NOT reveal unlocked predictions
    lb = (await client.get(f"/api/matches/{temp_match}/leaderboard")).json()["leaderboard"]
    assert lb == []
    assert id_a not in str(lb)


async def test_scoring_with_extras_idempotency_and_leaderboard_ranking(
    client: AsyncClient, db_session: AsyncSession, temp_match: str
) -> None:
    token_exact, id_exact, _ = await _signup_fan(client, "Exact Winner")
    token_adj, id_adj, _ = await _signup_fan(client, "Close Contender")
    token_miss, id_miss, _ = await _signup_fan(client, "Way Off")

    # Over 1 actual total will include extras: 4 + WD(1) + NB(1+2=3) + B(2) + LB(1) + 0 + 0 + 1 = 12 -> "11+"
    await client.post(
        f"/api/matches/{temp_match}/predictions",
        json={"innings": 1, "over": 1, "bucket": "11+"},
        headers={"Authorization": f"Bearer {token_exact}"},
    )
    await client.post(
        f"/api/matches/{temp_match}/predictions",
        json={"innings": 1, "over": 1, "bucket": "6-10"},
        headers={"Authorization": f"Bearer {token_adj}"},
    )
    await client.post(
        f"/api/matches/{temp_match}/predictions",
        json={"innings": 1, "over": 1, "bucket": "0-5"},
        headers={"Authorization": f"Bearer {token_miss}"},
    )

    deliveries = [
        ("4", None),
        ("WD", 1),
        ("NB", 3),   # 1 noball + 2 off bat = 3
        ("B", 2),    # 2 byes
        ("LB", 1),   # 1 legbye
        ("0", None),
        ("0", None),
        ("1", None), # 6th legal ball -> over 1 ends! Total = 12 -> "11+"
    ]
    for outcome, extra in deliveries:
        await step_match(db_session, temp_match, outcome=outcome, extra_runs=extra, run_callbacks=False)

    # Check exact points saved in DB and visible in personal history
    exact_me = (
        await client.get(
            f"/api/matches/{temp_match}/predictions/me",
            headers={"Authorization": f"Bearer {token_exact}"},
        )
    ).json()["predictions"][0]
    assert exact_me["scored"] is True
    assert exact_me["actual_runs"] == 12
    assert exact_me["actual_bucket"] == "11+"
    assert exact_me["points_awarded"] == 10

    adj_me = (
        await client.get(
            f"/api/matches/{temp_match}/predictions/me",
            headers={"Authorization": f"Bearer {token_adj}"},
        )
    ).json()["predictions"][0]
    assert adj_me["points_awarded"] == 3

    miss_me = (
        await client.get(
            f"/api/matches/{temp_match}/predictions/me",
            headers={"Authorization": f"Bearer {token_miss}"},
        )
    ).json()["predictions"][0]
    assert miss_me["points_awarded"] == 0

    # Verify duplicate scoring prevention (idempotency)
    second_score = await score_completed_over(db_session, temp_match, 1, 1, 1)
    assert second_score is None

    # Verify public leaderboard ranking
    lb = (await client.get(f"/api/matches/{temp_match}/leaderboard")).json()["leaderboard"]
    assert [(e["rank"], e["user_id"], e["points"], e["exact_hits"]) for e in lb] == [
        (1, id_exact, 10, 1),
        (2, id_adj, 3, 0),
        (3, id_miss, 0, 0),
    ]


async def test_ws_leaderboard_broadcast_on_over_completion(
    live_server: dict, db_session: AsyncSession, temp_match: str
) -> None:
    http_base, ws_base = live_server["http"], live_server["ws"]
    settings = get_settings()
    email = f"wsfan-{uuid.uuid4().hex[:8]}@example.com"

    try:
        async with httpx.AsyncClient() as hc:
            signup = await hc.post(
                f"{http_base}/api/auth/signup",
                json={"email": email, "password": "WsFanPassword1!", "name": "WS Predictor"},
            )
            assert signup.status_code == 201
            fan_token = signup.json()["token"]

            admin_login = await hc.post(
                f"{http_base}/api/auth/login",
                json={"email": settings.seed_admin_email, "password": settings.seed_admin_password},
            )
            admin_token = admin_login.json()["token"]

            # Predict over 1 = "6-10"
            pred = await hc.post(
                f"{http_base}/api/matches/{temp_match}/predictions",
                json={"innings": 1, "over": 1, "bucket": "6-10"},
                headers={"Authorization": f"Bearer {fan_token}"},
            )
            assert pred.status_code == 201

            async with websockets.connect(f"{ws_base}/ws?matchId={temp_match}&since=0") as ws:
                # Bowl 6 legal balls totalling 8 runs (2,1,2,1,1,1) -> exact match "6-10" (+10 pts)
                for out in ["2", "1", "2", "1", "1", "1"]:
                    r = await hc.post(
                        f"{http_base}/api/matches/{temp_match}/simulate",
                        json={"action": "step", "outcome": out},
                        headers={"Authorization": f"Bearer {admin_token}"},
                    )
                    assert r.status_code == 200

                received_types = {}
                deadline = time.monotonic() + 3.0
                while len(received_types) < 2 and time.monotonic() < deadline:
                    msg = json.loads(await asyncio.wait_for(ws.recv(), timeout=2.0))
                    if msg.get("type") in ("prediction_scored", "leaderboard"):
                        received_types[msg["type"]] = msg

                assert "prediction_scored" in received_types
                assert received_types["prediction_scored"]["actual_runs"] == 8
                assert received_types["prediction_scored"]["actual_bucket"] == "6-10"
                assert "bucket" not in received_types["prediction_scored"]  # no private pick leaked

                assert "leaderboard" in received_types
                lb = received_types["leaderboard"]["leaderboard"]
                assert len(lb) == 1
                assert lb[0]["name"] == "WS Predictor"
                assert lb[0]["points"] == 10
                assert lb[0]["exact_hits"] == 1
    finally:
        await db_session.execute(delete(User).where(User.email == email))
        await db_session.commit()
