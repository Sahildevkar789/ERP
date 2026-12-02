from datetime import datetime, timezone
from fastapi import APIRouter, Depends

from app.config import Settings, get_settings
from app.schemas.forecast import (
    InsightsRequest,
    InsightsResponse,
    InventoryForecastRequest,
    InventoryForecastResponse,
    SalesForecastRequest,
    SalesForecastResponse,
)
from app.schemas.health import HealthResponse
from app.security import verify_ai_service_secret
from app.services.insights_service import generate_business_insights
from app.services.inventory_forecasting import forecast_inventory_demand
from app.services.sales_forecasting import generate_sales_forecast

router = APIRouter(prefix="/api/ai", tags=["AI"])


@router.get("/health", response_model=HealthResponse)
def ai_health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="retailflow-ai-service",
        version=settings.app_version,
        model_path=settings.model_path,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@router.post(
    "/forecast/sales",
    response_model=SalesForecastResponse,
    dependencies=[Depends(verify_ai_service_secret)],
)
def forecast_sales(payload: SalesForecastRequest) -> SalesForecastResponse:
    return generate_sales_forecast(
        company_id=payload.company_id,
        daily_sales=payload.daily_sales,
        horizon_days=payload.horizon_days,
        upcoming_festivals=payload.upcoming_festivals,
        upcoming_promotions=payload.upcoming_promotions,
        stock_availability_ratio=payload.stock_availability_ratio,
    )


@router.post(
    "/forecast/inventory",
    response_model=InventoryForecastResponse,
    dependencies=[Depends(verify_ai_service_secret)],
)
def forecast_inventory(
    payload: InventoryForecastRequest,
) -> InventoryForecastResponse:
    return forecast_inventory_demand(
        company_id=payload.company_id,
        items=payload.items,
    )


@router.post(
    "/insights/top-products",
    response_model=InsightsResponse,
    dependencies=[Depends(verify_ai_service_secret)],
)
def top_product_insights(payload: InsightsRequest) -> InsightsResponse:
    return generate_business_insights(
        company_id=payload.company_id,
        daily_sales=payload.daily_sales,
        items=payload.items,
        currency=payload.currency,
    )
