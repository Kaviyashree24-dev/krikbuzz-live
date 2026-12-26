"""PostgreSQL ORM models for Krikbuzz Live."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    """Registered user with server-enforced role ('fan' or 'admin')."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('fan', 'admin')", name="ck_users_role"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="fan")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

    predictions: Mapped[list["Prediction"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    chat_messages: Mapped[list["ChatMessage"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class Match(Base):
    """Cricket match metadata and live state (includes always-live 'demo' match)."""

    __tablename__ = "matches"
    __table_args__ = (
        CheckConstraint(
            "status IN ('live', 'paused', 'innings_break', 'completed')",
            name="ck_matches_status",
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    team_a: Mapped[str] = mapped_column(String(80), nullable=False)
    team_b: Mapped[str] = mapped_column(String(80), nullable=False)
    team_a_short: Mapped[str] = mapped_column(String(10), nullable=False)
    team_b_short: Mapped[str] = mapped_column(String(10), nullable=False)
    venue: Mapped[str] = mapped_column(
        String(160), nullable=False, default="Wankhede Stadium, Mumbai"
    )
    max_overs: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    cycle: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    current_innings: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="live")
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Monotonically increasing across cycles so reconnecting clients never lose order
    last_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    first_innings_target: Mapped[int | None] = mapped_column(Integer, nullable=True)
    result_text: Mapped[str | None] = mapped_column(String(255), nullable=True)
    innings_1_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    innings_2_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    sim_interval_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=2500)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    balls: Mapped[list["Ball"]] = relationship(
        back_populates="match", cascade="all, delete-orphan"
    )
    predictions: Mapped[list["Prediction"]] = relationship(
        back_populates="match", cascade="all, delete-orphan"
    )
    chat_messages: Mapped[list["ChatMessage"]] = relationship(
        back_populates="match", cascade="all, delete-orphan"
    )


class Ball(Base):
    """Single sequenced delivery; legal balls advance overs, wides/no-balls do not."""

    __tablename__ = "balls"
    __table_args__ = (
        UniqueConstraint("match_id", "seq", name="uq_balls_match_seq"),
        Index("ix_balls_match_seq", "match_id", "seq"),
        Index("ix_balls_match_cycle_innings", "match_id", "cycle", "innings"),
        CheckConstraint(
            "extra_type IN ('none', 'wide', 'noball', 'bye', 'legbye')",
            name="ck_balls_extra_type",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    match_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    cycle: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    innings: Mapped[int] = mapped_column(Integer, nullable=False)
    # 0-indexed completed overs count before this delivery (0.1..0.6 for over 1)
    over_number: Mapped[int] = mapped_column(Integer, nullable=False)
    # Legal delivery count within this over (1..6 for legal balls; unchanged on extras)
    ball_in_over: Mapped[int] = mapped_column(Integer, nullable=False)
    # 1-indexed over this ball belongs to (used for prediction locking & scoring)
    target_over: Mapped[int] = mapped_column(Integer, nullable=False)
    is_legal: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    extra_type: Mapped[str] = mapped_column(String(16), nullable=False, default="none")
    runs_off_bat: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    extra_runs: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_runs: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_wicket: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    wicket_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    batter: Mapped[str] = mapped_column(String(100), nullable=False)
    bowler: Mapped[str] = mapped_column(String(100), nullable=False)
    event_label: Mapped[str] = mapped_column(String(16), nullable=False)
    commentary: Mapped[str | None] = mapped_column(Text, nullable=True)
    commentary_source: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

    match: Mapped["Match"] = relationship(back_populates="balls")


class Prediction(Base):
    """One runs-bucket prediction per fan per over, scored after the over completes."""

    __tablename__ = "predictions"
    __table_args__ = (
        UniqueConstraint(
            "match_id",
            "user_id",
            "cycle",
            "innings",
            "over_number",
            name="uq_predictions_once_per_over",
        ),
        CheckConstraint("bucket IN ('0-5', '6-10', '11+')", name="ck_predictions_bucket"),
        Index("ix_predictions_match_lookup", "match_id", "cycle", "innings", "over_number"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    match_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    cycle: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    innings: Mapped[int] = mapped_column(Integer, nullable=False)
    # 1-indexed over number (1..max_overs)
    over_number: Mapped[int] = mapped_column(Integer, nullable=False)
    bucket: Mapped[str] = mapped_column(String(10), nullable=False)
    actual_runs: Mapped[int | None] = mapped_column(Integer, nullable=True)
    actual_bucket: Mapped[str | None] = mapped_column(String(10), nullable=True)
    points_awarded: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    scored: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="predictions")
    match: Mapped["Match"] = relationship(back_populates="predictions")


class ChatMessage(Base):
    """Moderated real-time fan chat message stored per match."""

    __tablename__ = "chat_messages"
    __table_args__ = (Index("ix_chat_match_created", "match_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    match_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    user_name: Mapped[str] = mapped_column(String(120), nullable=False)
    user_role: Mapped[str] = mapped_column(String(20), nullable=False, default="fan")
    text: Mapped[str] = mapped_column(Text, nullable=False)
    moderation_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="approved"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="chat_messages")
    match: Mapped["Match"] = relationship(back_populates="chat_messages")
