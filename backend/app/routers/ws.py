"""WebSocket endpoint: /ws?matchId={id}&since={seq}."""

import json
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app.cricket_math import serialize_ball
from app.database import AsyncSessionLocal
from app.models import Ball, Match
from app.ws_manager import ws_hub

logger = logging.getLogger("krikbuzz.ws.router")

router = APIRouter(tags=["websocket"])


@router.websocket("/ws")
async def match_websocket(websocket: WebSocket) -> None:
    """Stream missed balls in order (seq > since), then push live updates for matchId."""
    match_id = (websocket.query_params.get("matchId") or "").strip()
    raw_since = websocket.query_params.get("since", "0").strip()

    await websocket.accept()

    if not match_id:
        await websocket.send_json(
            {
                "type": "error",
                "code": "invalid_match_id",
                "message": "Query parameter 'matchId' is required.",
            }
        )
        await websocket.close(code=4400)
        return

    try:
        since = int(raw_since)
        if since < 0:
            raise ValueError("negative since")
    except ValueError:
        await websocket.send_json(
            {
                "type": "error",
                "code": "invalid_since",
                "message": "Query parameter 'since' must be a non-negative integer.",
            }
        )
        await websocket.close(code=4400)
        return

    # Verify the match exists in PostgreSQL before joining its room.
    async with AsyncSessionLocal() as session:
        match = await session.get(Match, match_id)
        if match is None:
            await websocket.send_json(
                {
                    "type": "error",
                    "code": "match_not_found",
                    "message": f"Match '{match_id}' not found.",
                }
            )
            await websocket.close(code=4404)
            return

    # Register in 'replaying' mode BEFORE querying missed balls so no live event is lost.
    conn = ws_hub.register_replaying(match_id=match_id, websocket=websocket, since=since)
    try:
        async with AsyncSessionLocal() as session:
            result = await session.execute(
                select(Ball)
                .where(Ball.match_id == match_id, Ball.seq > since)
                .order_by(Ball.seq.asc())
            )
            missed_balls = [
                serialize_ball(ball).model_dump() for ball in result.scalars().all()
            ]

        await ws_hub.replay_and_activate(conn, missed_balls)

        # Keep socket open and safely handle pings or malformed client messages.
        while True:
            raw_text = await websocket.receive_text()
            try:
                msg = json.loads(raw_text)
            except json.JSONDecodeError:
                await ws_hub.send_event(
                    conn,
                    {
                        "type": "error",
                        "code": "malformed_json",
                        "message": "Messages must be valid JSON.",
                    },
                )
                continue

            if not isinstance(msg, dict):
                await ws_hub.send_event(
                    conn,
                    {
                        "type": "error",
                        "code": "invalid_message",
                        "message": "Message payload must be a JSON object.",
                    },
                )
                continue

            if msg.get("type") == "ping":
                await ws_hub.send_event(conn, {"type": "pong"})
    except WebSocketDisconnect:
        logger.debug("WebSocket disconnected cleanly (match=%s)", match_id)
    except Exception:
        logger.debug("WebSocket closed with error (match=%s)", match_id, exc_info=True)
    finally:
        ws_hub.unregister(conn)
