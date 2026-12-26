"""Pydantic request and response schemas for Krikbuzz Live API."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class SignupRequest(BaseModel):
    """Public registration payload.

    Role is intentionally omitted so callers can never self-assign 'admin'.
    """

    email: EmailStr
    password: str = Field(min_length=6, max_length=72)
    name: str = Field(min_length=1, max_length=120)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Name cannot be blank.")
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes.")
        return value


class LoginRequest(BaseModel):
    """Login payload for existing users."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class UserOut(BaseModel):
    """Safe public representation of a user (never includes password_hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    name: str
    role: Literal["fan", "admin"]
    created_at: datetime | None = None


class AuthResponse(BaseModel):
    """Exact auth contract returned by signup and login."""

    token: str
    user: UserOut


# --- Phase 3: Matches, Balls, Summary & Simulator ---
OutcomeCode = Literal["0", "1", "2", "3", "4", "6", "W", "WD", "NB", "B", "LB"]


class BallOut(BaseModel):
    """Serialized ball delivery matching both REST and WebSocket contracts."""

    type: Literal["ball"] = "ball"
    id: int
    match_id: str
    seq: int
    cycle: int
    innings: int
    over_number: int
    ball_in_over: int
    target_over: int
    over_display: str
    is_legal: bool
    extra_type: str
    runs_off_bat: int
    extra_runs: int
    total_runs: int
    is_wicket: bool
    wicket_type: str | None = None
    batter: str
    bowler: str
    event_label: str
    commentary: str | None = None
    commentary_source: str | None = None
    created_at: str


class BallsResponse(BaseModel):
    """Exact contract for GET /api/matches/{id}/balls?since={seq}."""

    balls: list[BallOut]


class InningsScoreboard(BaseModel):
    innings: int
    batting_team: str
    batting_short: str
    bowling_team: str
    bowling_short: str
    runs: int
    wickets: int
    legal_balls: int
    overs_display: str
    run_rate: float
    extras_total: int
    extras_breakdown: dict[str, int]
    is_complete: bool


class MatchOut(BaseModel):
    id: str
    title: str
    team_a: str
    team_b: str
    team_a_short: str
    team_b_short: str
    venue: str
    max_overs: int
    cycle: int
    current_innings: int
    status: str
    is_demo: bool
    demo_label: str
    last_seq: int
    first_innings_target: int | None = None
    result_text: str | None = None
    innings_1_summary: str | None = None
    innings_2_summary: str | None = None
    sim_interval_ms: int
    score: InningsScoreboard | None = None
    innings_scores: list[InningsScoreboard] = []
    updated_at: str


class MatchesResponse(BaseModel):
    matches: list[MatchOut]


class BatterStat(BaseModel):
    name: str
    runs: int
    balls: int
    fours: int
    sixes: int
    strike_rate: float
    is_out: bool
    dismissal: str | None = None


class BowlerStat(BaseModel):
    name: str
    legal_balls: int
    overs_display: str
    runs_conceded: int
    wickets: int
    wides: int
    noballs: int
    economy: float


class OverSummary(BaseModel):
    innings: int
    over: int
    runs: int
    wickets: int
    legal_balls: int
    is_complete: bool
    events: list[str]


class FallOfWicket(BaseModel):
    wicket_number: int
    score: int
    overs_display: str
    batter: str
    dismissal: str


class MatchSummaryOut(BaseModel):
    match: MatchOut
    innings_1: InningsScoreboard
    innings_2: InningsScoreboard
    required_runs: int | None = None
    balls_remaining: int | None = None
    required_run_rate: float | None = None
    current_open_over: int
    batting_card_1: list[BatterStat]
    bowling_card_1: list[BowlerStat]
    batting_card_2: list[BatterStat]
    bowling_card_2: list[BowlerStat]
    fall_of_wickets_1: list[FallOfWicket] = []
    fall_of_wickets_2: list[FallOfWicket] = []
    recent_balls: list[BallOut]
    over_summaries: list[OverSummary]
    top_scorer: BatterStat | None = None
    top_wicket_taker: BowlerStat | None = None


class SimulateRequest(BaseModel):
    """Admin-only simulator control payload."""

    action: Literal["step", "pause", "resume", "reset"] = "step"
    outcome: OutcomeCode | None = None
    extra_runs: int | None = Field(default=None, ge=1, le=4)
    wicket_type: Literal["bowled", "caught", "lbw", "runout"] | None = None


class SimulateResponse(BaseModel):
    action: str
    match: MatchOut
    ball: BallOut | None = None
    message: str


# --- Phase 5: Over Predictions & Live Leaderboard ---
PredictionBucket = Literal["0-5", "6-10", "11+"]


class PredictionCreateRequest(BaseModel):
    innings: int = Field(ge=1, le=2)
    over: int = Field(ge=1, le=50)
    bucket: PredictionBucket


class PredictionOut(BaseModel):
    id: str
    match_id: str
    user_id: str
    cycle: int
    innings: int
    over: int
    bucket: PredictionBucket
    actual_runs: int | None = None
    actual_bucket: PredictionBucket | None = None
    points_awarded: int
    scored: bool
    updated: bool = False
    created_at: str


class PredictionsMeResponse(BaseModel):
    predictions: list[PredictionOut]
    current_open_over: int
    current_innings: int
    cycle: int


class LeaderboardEntry(BaseModel):
    rank: int
    user_id: str
    name: str
    points: int
    exact_hits: int
    adjacent_hits: int
    total_predictions: int


class LeaderboardResponse(BaseModel):
    leaderboard: list[LeaderboardEntry]


# --- Phase 6: Fan Chat & Ask the Match ---
class ChatCreateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)

    @field_validator("text")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Chat message cannot be blank.")
        return cleaned


class ChatMessageOut(BaseModel):
    id: str
    match_id: str
    user_id: str
    user_name: str
    user_role: str
    text: str
    moderation_status: str
    moderation_source: str = "fallback-moderation"
    created_at: str


class ChatListResponse(BaseModel):
    messages: list[ChatMessageOut]


class AskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=400)

    @field_validator("question")
    @classmethod
    def strip_question(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Question must be at least 2 characters.")
        return cleaned


class AskResponse(BaseModel):
    answer: str
    grounded: bool = True
    source: str = "grounded-engine"
    facts_used: dict | None = None
