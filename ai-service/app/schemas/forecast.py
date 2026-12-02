from typing import List, Optional
from pydantic import BaseModel, Field


class DailySalesPoint(BaseModel):
    date: str
    revenue_paise: int = Field(ge=0)
    orders: int = Field(ge=0)
    units: int = Field(default=0, ge=0)


class SalesForecastRequest(BaseModel):
    company_id: str = Field(min_length=1)
    currency: str = "INR"
    horizon_days: int = Field(default=30, ge=7, le=30)
    daily_sales: List[DailySalesPoint] = Field(default_factory=list)


class ModelMetricItem(BaseModel):
    model_name: str
    mae_paise: float
    rmse_paise: float
    mape_percent: Optional[float] = None


class ForecastPoint(BaseModel):
    date: str
    predicted_revenue_paise: int
    lower_bound_paise: int
    upper_bound_paise: int


class SalesForecastResponse(BaseModel):
    company_id: str
    model_version: str
    model_used: str
    prediction_timestamp: str
    insufficient_data: bool
    history_days: int
    disclaimer: str
    forecast_7d_total_paise: int
    forecast_30d_total_paise: int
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
    days_of_stock_remaining: Optional[float]
    lead_time_days: int
    lead_time_source: str
    suggested_reorder_qty: int
    suggested_reorder_date: Optional[str]
    stockout_risk: str
    insufficient_data: bool


class InventoryForecastResponse(BaseModel):
    company_id: str
    model_version: str
    prediction_timestamp: str
    disclaimer: str
    items: List[ProductDemandForecast]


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
