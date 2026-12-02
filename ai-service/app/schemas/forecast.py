from typing import List, Optional
from pydantic import BaseModel, Field


class DailySalesPoint(BaseModel):
    date: str
    revenue_paise: int = Field(ge=0)
    orders: int = Field(ge=0)
    units: int = Field(default=0, ge=0)
    discount_paise: int = Field(default=0, ge=0)
    avg_price_paise: Optional[float] = Field(default=None, ge=0)
    is_festival: int = Field(default=0, ge=0, le=1)
    has_promotion: int = Field(default=0, ge=0, le=1)
    in_stock_ratio: float = Field(default=1.0, ge=0.0, le=1.0)


class ScheduledWindowInput(BaseModel):
    name: str
    start_date: str
    end_date: str
    expected_lift_percent: float = 0.0
    is_recurring_annual: bool = True


class SalesForecastRequest(BaseModel):
    company_id: str = Field(min_length=1)
    currency: str = "INR"
    horizon_days: int = Field(default=30, ge=7, le=90)
    daily_sales: List[DailySalesPoint] = Field(default_factory=list)
    upcoming_festivals: List[ScheduledWindowInput] = Field(default_factory=list)
    upcoming_promotions: List[ScheduledWindowInput] = Field(default_factory=list)
    stock_availability_ratio: float = Field(default=1.0, ge=0.0, le=1.0)


class ModelMetricItem(BaseModel):
    model_name: str
    mae_paise: float
    rmse_paise: float
    wape_percent: Optional[float] = None
    mape_percent: Optional[float] = None


class ForecastPoint(BaseModel):
    date: str
    predicted_revenue_paise: int
    lower_bound_paise: int
    upper_bound_paise: int
    is_festival_window: bool = False
    is_promotion_window: bool = False


class SalesForecastResponse(BaseModel):
    company_id: str
    model_version: str
    model_used: str
    prediction_timestamp: str
    insufficient_data: bool
    history_days: int
    annual_seasonality_enabled: bool = False
    data_sufficiency_warning: Optional[str] = None
    disclaimer: str
    forecast_7d_total_paise: int
    forecast_30d_total_paise: int
    forecast_90d_total_paise: int = 0
    forecast_series: List[ForecastPoint]
    model_comparison: List[ModelMetricItem] = Field(default_factory=list)


class ProductDailySale(BaseModel):
    date: str
    units: int = Field(ge=0)
    revenue_paise: int = Field(ge=0)


class ProductInventoryInput(BaseModel):
    product_id: str
    sku: str
    product_name: str
    category_name: str = "Uncategorized"
    current_stock: int
    reorder_level: int = Field(default=10, ge=0)
    minimum_stock_level: int = Field(default=5, ge=0)
    lead_time_days: Optional[int] = Field(default=None, ge=1)
    seasonal_multiplier: float = Field(default=1.0, ge=0.2, le=5.0)
    sales_history: List[ProductDailySale] = Field(default_factory=list)


class InventoryForecastRequest(BaseModel):
    company_id: str = Field(min_length=1)
    items: List[ProductInventoryInput] = Field(default_factory=list)


class ProductDemandForecast(BaseModel):
    product_id: str
    sku: str
    product_name: str
    category_name: str
    current_stock: int
    avg_daily_demand: float
    expected_demand_7d: int
    expected_demand_30d: int
    expected_demand_90d: int = 0
    upcoming_seasonal_demand_30d: int = 0
    days_of_stock_remaining: Optional[float]
    expected_stockout_date: Optional[str] = None
    lead_time_days: int
    lead_time_source: str
    suggested_reorder_qty: int
    suggested_reorder_date: Optional[str]
    stockout_risk: str
    insufficient_data: bool


class CategoryDemandSummary(BaseModel):
    category_name: str
    product_count: int
    total_current_stock: int
    expected_demand_30d: int
    expected_demand_90d: int
    at_risk_products: int


class InventoryForecastResponse(BaseModel):
    company_id: str
    model_version: str
    prediction_timestamp: str
    disclaimer: str
    items: List[ProductDemandForecast]
    category_summaries: List[CategoryDemandSummary] = Field(default_factory=list)


class InsightsRequest(BaseModel):
    company_id: str = Field(min_length=1)
    currency: str = "INR"
    daily_sales: List[DailySalesPoint] = Field(default_factory=list)
    items: List[ProductInventoryInput] = Field(default_factory=list)


class ProductPerformanceItem(BaseModel):
    product_id: str
    sku: str
    product_name: str
    category_name: str
    total_units: int
    total_revenue_paise: int
    recent_14d_units: int
    previous_14d_units: int
    trend_percent: Optional[float]


class BusinessInsightItem(BaseModel):
    type: str
    severity: str
    title: str
    description: str


class InsightsResponse(BaseModel):
    company_id: str
    model_version: str
    prediction_timestamp: str
    disclaimer: str
    best_selling_products: List[ProductPerformanceItem]
    slow_moving_products: List[ProductPerformanceItem]
    rising_demand_products: List[ProductPerformanceItem]
    declining_demand_products: List[ProductPerformanceItem]
    insights: List[BusinessInsightItem]
