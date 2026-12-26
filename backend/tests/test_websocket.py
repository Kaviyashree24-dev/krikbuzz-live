"""Automated tests for Phase 4: WebSocket hub, replay, isolation, and 50-client fan-out."""

import asyncio
import json
import time
import uuid

import httpx
import pytest
import websockets
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Match
from app.ws_manager import MatchWebSocketHub, ws_hub


async def _create_match(match_id: str, db_session: AsyncSession) -> None:
    match = Match(
        id=match_id,
        title=f"WS Test {match_id} (Simulated Demo)",
        team_a="Alpha XI",
        team_b="Beta XI",
        team_a_short="ALP",
        team_b_short="BET",
        venue="WS Test Stadium",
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


async def _cleanup_match(match_id: str, db_session: AsyncSession) -> None:
    await db_session.execute(delete(Match).where(Match.id == match_id))
    await db_session.commit()


async def _admin_headers(base_http: str) -> dict[str, str]:
    settings = get_settings()
    async with httpx.AsyncClient() as hc:
        r = await hc.post(
            f"{base_http}/api/auth/login",
            json={
                "email": settings.seed_admin_email,
                "password": settings.seed_admin_password,
            },
        )
        assert r.status_code == 200
        return {"Authorization": f"Bearer {r.json()['token']}"}


async def _recv_next_ball(ws, timeout: float = 3.0) -> dict:
    deadline = time.monotonic() + timeout
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("Timed out waiting for WebSocket ball event")
        raw = await asyncio.wait_for(ws.recv(), timeout=remaining)
        data = json.loads(raw)
        if data.get("type") == "ball":
            return data


async def test_ws_invalid_params_and_malformed_messages(
    live_server: dict, db_session: AsyncSession
) -> None:
    ws_base = live_server["ws"]

    # Missing matchId
    async with websockets.connect(f"{ws_base}/ws") as ws:
        err = json.loads(await ws.recv())
        assert err["type"] == "error"
        assert err["code"] == "invalid_match_id"

    # Negative since
    async with websockets.connect(f"{ws_base}/ws?matchId=demo&since=-1") as ws:
        err = json.loads(await ws.recv())
        assert err["type"] == "error"
        assert err["code"] == "invalid_since"

    # Non-integer since
    async with websockets.connect(f"{ws_base}/ws?matchId=demo&since=abc") as ws:
        err = json.loads(await ws.recv())
        assert err["type"] == "error"
        assert err["code"] == "invalid_since"

    # Unknown matchId
    async with websockets.connect(f"{ws_base}/ws?matchId=does-not-exist&since=0") as ws:
        err = json.loads(await ws.recv())
        assert err["type"] == "error"
        assert err["code"] == "match_not_found"

    # Valid match handles malformed JSON, non-object JSON, and ping/pong safely
    match_id = f"ws-malformed-{uuid.uuid4().hex[:6]}"
    await _create_match(match_id, db_session)
    try:
        async with websockets.connect(f"{ws_base}/ws?matchId={match_id}&since=0") as ws:
            await ws.send("this is not json")
            r1 = json.loads(await ws.recv())
            assert r1["type"] == "error" and r1["code"] == "malformed_json"

            await ws.send(json.dumps([1, 2, 3]))
            r2 = json.loads(await ws.recv())
            assert r2["type"] == "error" and r2["code"] == "invalid_message"

            await ws.send(json.dumps({"type": "ping"}))
            r3 = json.loads(await ws.recv())
            assert r3 == {"type": "pong"}
    finally:
        await _cleanup_match(match_id, db_session)


async def test_ws_reconnect_replay_order_and_live_transition(
    live_server: dict, db_session: AsyncSession
) -> None:
    match_id = f"ws-replay-{uuid.uuid4().hex[:6]}"
    await _create_match(match_id, db_session)
    http_base, ws_base = live_server["http"], live_server["ws"]
    headers = await _admin_headers(http_base)

    try:
        async with httpx.AsyncClient() as hc:
            # Generate balls 1..6 BEFORE the client reconnects
            for outcome in ["1", "4", "0", "6", "WD", "2"]:
                r = await hc.post(
                    f"{http_base}/api/matches/{match_id}/simulate",
                    json={"action": "step", "outcome": outcome},
                    headers=headers,
                )
                assert r.status_code == 200

            # Client reconnects with since=3 -> must receive 4, 5, 6 in order, then live 7, 8
            async with websockets.connect(f"{ws_base}/ws?matchId={match_id}&since=3") as ws:
                replayed = [await _recv_next_ball(ws) for _ in range(3)]
                assert [b["seq"] for b in replayed] == [4, 5, 6]

                # Trigger live balls 7 and 8
                for outcome in ["4", "W"]:
                    r = await hc.post(
                        f"{http_base}/api/matches/{match_id}/simulate",
                        json={"action": "step", "outcome": outcome},
                        headers=headers,
                    )
                    assert r.status_code == 200

                live = [await _recv_next_ball(ws) for _ in range(2)]
                assert [b["seq"] for b in live] == [7, 8]

                # Verify combined sequence is strictly increasing, zero gaps, zero duplicates
                all_seqs = [b["seq"] for b in replayed + live]
                assert all_seqs == [4, 5, 6, 7, 8]
    finally:
        await _cleanup_match(match_id, db_session)


async def test_ws_hub_buffers_and_deduplicates_during_replay() -> None:
    """Direct unit test proving zero gaps & zero duplicates during mid-replay broadcasts."""
    sent: list[dict] = []

    class FakeSocket:
        async def send_json(self, payload: dict) -> None:
            sent.append(payload)

    hub = MatchWebSocketHub()
    conn = hub.register_replaying("m1", FakeSocket(), since=0)  # type: ignore[arg-type]

    # Simulate live balls arriving while DB replay is still in progress (including dup seq=3)
    await hub.broadcast("m1", {"type": "ball", "seq": 5})
    await hub.broadcast("m1", {"type": "ball", "seq": 3})
    await hub.broadcast("m1", {"type": "ball", "seq": 4})

    # Complete DB replay with balls 1, 2, 3
    await hub.replay_and_activate(
        conn,
        [
            {"type": "ball", "seq": 1},
            {"type": "ball", "seq": 2},
            {"type": "ball", "seq": 3},
        ],
    )
    assert conn.state == "live"
    await hub.broadcast("m1", {"type": "ball", "seq": 6})
    await hub.broadcast("m1", {"type": "ball", "seq": 6})  # duplicate ignored

    assert [m["seq"] for m in sent] == [1, 2, 3, 4, 5, 6]


async def test_ws_multiple_matches_isolated_and_disconnect_cleanup(
    live_server: dict, db_session: AsyncSession
) -> None:
    match_a = f"ws-a-{uuid.uuid4().hex[:6]}"
    match_b = f"ws-b-{uuid.uuid4().hex[:6]}"
    await _create_match(match_a, db_session)
    await _create_match(match_b, db_session)
    http_base, ws_base = live_server["http"], live_server["ws"]
    headers = await _admin_headers(http_base)

    try:
        async with (
            websockets.connect(f"{ws_base}/ws?matchId={match_a}&since=0") as ws_a,
            websockets.connect(f"{ws_base}/ws?matchId={match_b}&since=0") as ws_b,
            httpx.AsyncClient() as hc,
        ):
            # Trigger a ball on match A and a ball on match B
            r_a = await hc.post(
                f"{http_base}/api/matches/{match_a}/simulate",
                json={"action": "step", "outcome": "6"},
                headers=headers,
            )
            r_b = await hc.post(
                f"{http_base}/api/matches/{match_b}/simulate",
                json={"action": "step", "outcome": "W"},
                headers=headers,
            )
            assert r_a.status_code == 200 and r_b.status_code == 200

            ball_a = await _recv_next_ball(ws_a)
            ball_b = await _recv_next_ball(ws_b)
            assert ball_a["match_id"] == match_a and ball_a["event_label"] == "6"
            assert ball_b["match_id"] == match_b and ball_b["event_label"] == "W"

            # Confirm neither socket receives a leaked ball from the other match
            with pytest.raises(TimeoutError):
                await _recv_next_ball(ws_a, timeout=0.25)
            with pytest.raises(TimeoutError):
                await _recv_next_ball(ws_b, timeout=0.25)

        # Allow server disconnect handlers to run, then confirm cleanup
        await asyncio.sleep(0.2)
        assert ws_hub.room_size(match_a) == 0
        assert ws_hub.room_size(match_b) == 0
    finally:
        await _cleanup_match(match_a, db_session)
        await _cleanup_match(match_b, db_session)


async def test_ws_50_simultaneous_clients_under_1_second_fanout(
    live_server: dict, db_session: AsyncSession
) -> None:
    """Connect 50 real WebSocket clients and measure actual end-to-end delivery latency."""
    match_id = f"ws-50-{uuid.uuid4().hex[:6]}"
    await _create_match(match_id, db_session)
    http_base, ws_base = live_server["http"], live_server["ws"]
    headers = await _admin_headers(http_base)
    client_count = 50
    sockets = []

    try:
        # Connect 50 simultaneous real WebSocket clients
        sockets = await asyncio.gather(
            *(
                websockets.connect(f"{ws_base}/ws?matchId={match_id}&since=0")
                for _ in range(client_count)
            )
        )
        assert len(sockets) == 50

        async def wait_ball(idx: int, ws, t0: float) -> tuple[int, int, float]:
            ball = await _recv_next_ball(ws, timeout=5.0)
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            return idx, ball["seq"], elapsed_ms

        async with httpx.AsyncClient() as hc:
            t_start = time.perf_counter()
            waiters = [
                asyncio.create_task(wait_ball(i, ws, t_start))
                for i, ws in enumerate(sockets)
            ]
            # Let listeners start waiting on the sockets, then record t_emit right before API call
            await asyncio.sleep(0.05)
            t_emit = time.perf_counter()
            r = await hc.post(
                f"{http_base}/api/matches/{match_id}/simulate",
                json={"action": "step", "outcome": "4"},
                headers=headers,
            )
            assert r.status_code == 200
            expected_seq = r.json()["ball"]["seq"]
            results = await asyncio.gather(*waiters)

        # Measure latency relative to trigger moment (minus pre-wait sleep)
        offset_ms = (t_emit - t_start) * 1000.0
        latencies = [max(0.0, elapsed - offset_ms) for _, _, elapsed in results]
        seqs = [seq for _, seq, _ in results]

        assert all(s == expected_seq for s in seqs)
        min_ms = min(latencies)
        avg_ms = sum(latencies) / len(latencies)
        max_ms = max(latencies)

        print(
            f"\n[50-CLIENT WS FAN-OUT] clients={client_count} seq={expected_seq} "
            f"min={min_ms:.1f}ms avg={avg_ms:.1f}ms max={max_ms:.1f}ms"
        )
        assert max_ms < 1000.0, f"Fan-out exceeded 1s target: max={max_ms:.1f}ms"
    finally:
        if sockets:
            await asyncio.gather(*(ws.close() for ws in sockets), return_exceptions=True)
        await _cleanup_match(match_id, db_session)
