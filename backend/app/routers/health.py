"""Health check endpoint required by the hackathon API contract."""

from fastapi import APIRouter

router = APIRouter(tags=["health"])


@router.get("/api/health")
async def health_check() -> dict[str, str]:
    """Return exact contract response confirming the API is up."""
    return {"status": "ok"}
