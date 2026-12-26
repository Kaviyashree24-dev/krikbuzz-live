"""Application configuration loaded safely from environment variables."""

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed settings loaded from environment variables or a local .env file."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Krikbuzz Live API"
    environment: str = "development"

    # Database
    database_url: str = (
        "postgresql+asyncpg://krikbuzz:krikbuzz_dev_pass@localhost:5432/krikbuzz"
    )

    # Security / JWT
    jwt_secret: str = "dev-only-insecure-secret-change-in-production-32bytes"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440

    # Seeded accounts (override in production via environment variables)
    seed_admin_email: str = "admin@krikbuzz.live"
    seed_admin_password: str = "ChangeMeAdmin123!"
    seed_admin_name: str = "Match Admin"

    seed_fan_email: str = "fan@krikbuzz.live"
    seed_fan_password: str = "ChangeMeFan123!"
    seed_fan_name: str = "Aarav Sharma"

    # Google Gemini AI
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_timeout_seconds: float = 4.0

    # Simulator (5 overs per innings by default for fast looping demo)
    simulator_enabled: bool = True
    simulator_interval_ms: int = 2500
    demo_match_max_overs: int = 5
    innings_break_seconds: int = 6

    # Chat rate limit (5 messages per 10 seconds per user)
    chat_rate_limit_max: int = 5
    chat_rate_limit_window_seconds: int = 10

    # CORS
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        return origins or ["*"]

    @property
    def normalized_database_url(self) -> str:
        """Ensure postgres:// or postgresql:// URLs use the asyncpg driver."""
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return "postgresql+asyncpg://" + url[len("postgres://") :]
        if url.startswith("postgresql://") and "+asyncpg" not in url:
            return "postgresql+asyncpg://" + url[len("postgresql://") :]
        return url


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
