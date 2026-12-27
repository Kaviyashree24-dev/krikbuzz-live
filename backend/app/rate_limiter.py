"""Sliding-window in-memory rate limiter for fan chat (5 messages per 10 seconds/user)."""

import time
from collections import deque


class SlidingWindowRateLimiter:
    """Enforces max_requests per window_seconds per key (e.g. user_id)."""

    def __init__(self, max_requests: int = 5, window_seconds: float = 10.0) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = {}

    def check_and_record(self, key: str, now: float | None = None) -> tuple[bool, float]:
        """Return (allowed, retry_after_seconds). Records timestamp only when allowed."""
        ts = time.monotonic() if now is None else now
        bucket = self._hits.setdefault(key, deque())
        cutoff = ts - self.window_seconds

        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= self.max_requests:
            retry_after = max(0.1, round(self.window_seconds - (ts - bucket[0]), 2))
            return False, retry_after

        bucket.append(ts)
        return True, 0.0

    def reset(self, key: str | None = None) -> None:
        """Clear rate-limit history (useful for isolated tests)."""
        if key is None:
            self._hits.clear()
        else:
            self._hits.pop(key, None)


from app.config import get_settings

_settings = get_settings()
chat_rate_limiter = SlidingWindowRateLimiter(
    max_requests=_settings.chat_rate_limit_max,
    window_seconds=float(_settings.chat_rate_limit_window_seconds),
)
