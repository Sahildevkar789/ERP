from datetime import datetime, timezone
from fastapi import APIRouter, Depends

from app.config import Settings, get_settings
from app.schemas.health import HealthResponse

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse)
@router.get("/api/v1/health", response_model=HealthResponse)
def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="retailflow-ai-service",
        version=settings.app_version,
        model_path=settings.model_path,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
