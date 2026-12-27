"""Application configuration loaded safely from environment variables."""

from functools import lru_cache
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic_settings import BaseSettings, SettingsConfigDict

# Params accepted by libpq/psycopg/Neon URLs that cause asyncpg.connect() TypeError
_UNSUPPORTED_ASYNCPG_PARAMS = {"channel_binding", "gssencmode", "target_session_attrs"}


def normalize_asyncpg_url(raw_url: str) -> str:
    """Convert postgres:// / postgresql:// URLs to postgresql+asyncpg:// safely.

    - Translates libpq 'sslmode' -> asyncpg 'ssl' (require/verify-ca/verify-full -> require).
    - Strips unsupported asyncpg params such as Neon's 'channel_binding=require'.
    - Leaves local Docker Postgres URLs without query params unchanged.
    """
    url = raw_url.strip()
    if not url:
        return url

    parts = urlsplit(url)
    scheme = parts.scheme
    if scheme in ("postgres", "postgresql"):
        scheme = "postgresql+asyncpg"

    if not parts.query:
        return urlunsplit((scheme, parts.netloc, parts.path, "", parts.fragment))

    query_pairs = parse_qsl(parts.query, keep_blank_values=True)
    has_explicit_ssl = any(k.lower() == "ssl" for k, _ in query_pairs)
    cleaned: list[tuple[str, str]] = []

    for key, value in query_pairs:
        lk = key.lower()
        if lk in _UNSUPPORTED_ASYNCPG_PARAMS:
            continue
        if lk == "sslmode":
            if has_explicit_ssl:
                continue
            mode = value.lower().strip()
            if mode in ("require", "verify-ca", "verify-full"):
                cleaned.append(("ssl", "require"))
            elif mode == "disable":
                cleaned.append(("ssl", "disable"))
            elif mode in ("prefer", "allow"):
                cleaned.append(("ssl", "prefer"))
            continue
        cleaned.append((key, value))

    return urlunsplit((scheme, parts.netloc, parts.path, urlencode(cleaned), parts.fragment))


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
        """Ensure PostgreSQL URLs use asyncpg and compatible SSL query params."""
        return normalize_asyncpg_url(self.database_url)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
