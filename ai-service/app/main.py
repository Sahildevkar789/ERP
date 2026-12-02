from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI

from app.config import get_settings
from app.routes.ai import router as ai_router
from app.routes.assistant import router as assistant_router
from app.routes.health import router as health_router

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Path(settings.model_path).mkdir(parents=True, exist_ok=True)
    Path(settings.chroma_path).mkdir(parents=True, exist_ok=True)
    if not settings.ai_service_secret or len(settings.ai_service_secret) < 12:
        raise RuntimeError("AI_SERVICE_SECRET must be configured with at least 12 characters")
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="AI/ML forecasting and business insights service for RetailFlow ERP",
    lifespan=lifespan,
)

app.include_router(health_router)
app.include_router(ai_router)
app.include_router(assistant_router)
