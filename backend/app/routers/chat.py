"""Real-time fan chat endpoints with rate limiting (5 msgs / 10s) and AI moderation."""

from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai_service import moderate_chat_message
from app.database import get_db
from app.models import ChatMessage, Match, User
from app.rate_limiter import chat_rate_limiter
from app.schemas import ChatCreateRequest, ChatListResponse, ChatMessageOut
from app.security import get_current_user
from app.ws_manager import ws_hub

router = APIRouter(prefix="/api/matches", tags=["chat"])


def _serialize_chat(msg: ChatMessage, source: str = "approved") -> ChatMessageOut:
    created = msg.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return ChatMessageOut(
        id=msg.id,
        match_id=msg.match_id,
        user_id=msg.user_id,
        user_name=msg.user_name,
        user_role=msg.user_role,
        text=msg.text,
        moderation_status=msg.moderation_status,
        moderation_source=source,
        created_at=created.isoformat(),
    )


@router.get("/{match_id}/chat", response_model=ChatListResponse)
async def list_chat_messages(
    match_id: str,
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
) -> ChatListResponse:
    """Return the most recent approved fan chat messages in chronological order."""
    match = await db.get(Match, match_id)
    if match is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Match '{match_id}' not found.",
        )

    stmt = (
        select(ChatMessage)
        .where(
            ChatMessage.match_id == match_id,
            ChatMessage.moderation_status == "approved",
        )
        .order_by(ChatMessage.created_at.desc())
        .limit(limit)
    )
    rows = list((await db.execute(stmt)).scalars().all())
    rows.reverse()
    return ChatListResponse(messages=[_serialize_chat(m) for m in rows])


@router.post("/{match_id}/chat", response_model=ChatMessageOut, status_code=status.HTTP_201_CREATED)
async def post_chat_message(
    match_id: str,
    payload: ChatCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChatMessageOut:
    """Post a moderated real-time fan chat message (5 msgs / 10 seconds / user)."""
    match = await db.get(Match, match_id)
    if match is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Match '{match_id}' not found.",
        )

    # 1. Enforce per-user sliding window rate limit BEFORE calling AI moderation
    allowed_rate, retry_after = chat_rate_limiter.check_and_record(current_user.id)
    if not allowed_rate:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded (max 5 messages per 10 seconds). Retry in {retry_after:.1f}s.",
            headers={"Retry-After": str(max(1, int(retry_after + 0.99)))},
        )

    # 2. Moderate message with deterministic safety net + Gemini AI BEFORE saving/broadcasting
    is_allowed, reason, mod_source = await moderate_chat_message(payload.text)
    if not is_allowed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=reason,
        )

    # 3. Persist approved message in PostgreSQL and broadcast live over WebSocket
    record = ChatMessage(
        match_id=match_id,
        user_id=current_user.id,
        user_name=current_user.name,
        user_role=current_user.role,
        text=payload.text,
        moderation_status="approved",
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    out = _serialize_chat(record, source=mod_source)
    await ws_hub.broadcast(
        match_id,
        {
            "type": "chat",
            "match_id": match_id,
            "message": out.model_dump(),
        },
    )
    return out
