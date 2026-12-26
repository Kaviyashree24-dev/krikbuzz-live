"""WebSocket hub with per-match rooms, concurrent fan-out, and ordered reconnect replay.

Design guarantees:
1. Clients joining with ?since=N register in state='replaying' BEFORE querying PostgreSQL.
2. Any live events arriving during DB replay are buffered on the connection instead of dropped.
3. On replay completion, buffered events are flushed in sequence order with deduplication
   (skipping any ball whose seq <= last_sent_seq) under a per-client send lock.
4. Live broadcasts fan out concurrently via asyncio.gather with timeouts so one slow client
   never delays other viewers.
"""

import asyncio
import logging
from dataclasses import dataclass, field
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger("krikbuzz.ws")


@dataclass(eq=False)
class ClientConnection:
    websocket: WebSocket
    match_id: str
    last_sent_seq: int
    state: str = "replaying"  # 'replaying' | 'live'
    buffer: list[dict[str, Any]] = field(default_factory=list)
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    closed: bool = False


class MatchWebSocketHub:
    """In-memory per-match WebSocket connection manager."""

    def __init__(self, send_timeout_seconds: float = 2.0) -> None:
        self._rooms: dict[str, set[ClientConnection]] = {}
        self._send_timeout = send_timeout_seconds

    def room_size(self, match_id: str) -> int:
        return len(self._rooms.get(match_id, ()))

    def total_connections(self) -> int:
        return sum(len(clients) for clients in self._rooms.values())

    def register_replaying(
        self,
        match_id: str,
        websocket: WebSocket,
        since: int,
    ) -> ClientConnection:
        """Register a socket in 'replaying' mode BEFORE querying missed balls from DB."""
        conn = ClientConnection(
            websocket=websocket,
            match_id=match_id,
            last_sent_seq=since,
            state="replaying",
        )
        self._rooms.setdefault(match_id, set()).add(conn)
        return conn

    def unregister(self, conn: ClientConnection) -> None:
        """Safely remove a disconnected client and prune empty rooms."""
        conn.closed = True
        room = self._rooms.get(conn.match_id)
        if room is not None:
            room.discard(conn)
            if not room:
                self._rooms.pop(conn.match_id, None)

    async def send_event(self, conn: ClientConnection, payload: dict[str, Any]) -> bool:
        """Send one JSON message safely with ordering & ball seq deduplication."""
        if conn.closed:
            return False

        async with conn.send_lock:
            if conn.closed:
                return False

            if payload.get("type") == "ball":
                seq = payload.get("seq")
                if isinstance(seq, int):
                    if seq <= conn.last_sent_seq:
                        # Duplicate or already-delivered delivery -> skip cleanly
                        return True
                    await asyncio.wait_for(
                        conn.websocket.send_json(payload), timeout=self._send_timeout
                    )
                    conn.last_sent_seq = seq
                    return True

            await asyncio.wait_for(
                conn.websocket.send_json(payload), timeout=self._send_timeout
            )
            return True

    async def replay_and_activate(
        self,
        conn: ClientConnection,
        missed_balls: list[dict[str, Any]],
    ) -> None:
        """Send DB-missed balls in ascending seq order, flush buffered live events, go live."""
        # 1. Send missed deliveries from PostgreSQL strictly ordered by seq ASC
        for ball_payload in sorted(missed_balls, key=lambda b: b.get("seq", 0)):
            if conn.closed:
                return
            ok = await self.send_event(conn, ball_payload)
            if not ok:
                return

        # 2. Drain any live events that arrived mid-replay before switching to live
        while True:
            if conn.closed:
                return
            if not conn.buffer:
                # Synchronous switch (no await between empty check and assignment)
                conn.state = "live"
                return

            pending = conn.buffer
            conn.buffer = []

            ball_events = sorted(
                (e for e in pending if e.get("type") == "ball"),
                key=lambda e: e.get("seq", 0),
            )
            other_events = [e for e in pending if e.get("type") != "ball"]

            for event in ball_events + other_events:
                ok = await self.send_event(conn, event)
                if not ok:
                    return

    async def broadcast(self, match_id: str, payload: dict[str, Any]) -> int:
        """Broadcast an event concurrently to every client watching match_id.

        Returns the number of live clients successfully delivered to.
        """
        clients = list(self._rooms.get(match_id, ()))
        if not clients:
            return 0

        live_targets: list[ClientConnection] = []
        for conn in clients:
            if conn.closed:
                self.unregister(conn)
                continue
            if conn.state == "replaying":
                # Buffer without blocking; replay_and_activate will flush with dedup
                conn.buffer.append(payload)
            else:
                live_targets.append(conn)

        if not live_targets:
            return 0

        results = await asyncio.gather(
            *(self._safe_send_and_cleanup(conn, payload) for conn in live_targets),
            return_exceptions=False,
        )
        return sum(1 for ok in results if ok)

    async def _safe_send_and_cleanup(
        self, conn: ClientConnection, payload: dict[str, Any]
    ) -> bool:
        try:
            return await self.send_event(conn, payload)
        except Exception:
            logger.debug("Removing failed WebSocket client from match=%s", conn.match_id)
            self.unregister(conn)
            return False


ws_hub = MatchWebSocketHub()
