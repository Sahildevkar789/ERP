from datetime import datetime, timedelta, timezone
from typing import List
import math

from app.schemas.forecast import (
    InventoryForecastResponse,
    ProductDemandForecast,
    ProductInventoryInput,
)

MODEL_VERSION = "inventory-demand-v1.0"
DEFAULT_LEAD_TIME_DAYS = 7
SAFETY_COVERAGE_DAYS = 14
DISCLAIMER_TEXT = (
    "Demand and reorder recommendations are statistical estimates based on recent "
    "historical unit velocity and configured lead times."
)


def forecast_inventory_demand(
    company_id: str, items: List[ProductInventoryInput]
) -> InventoryForecastResponse:
    now_utc = datetime.now(timezone.utc)
    today = now_utc.date()
    results: List[ProductDemandForecast] = []

    for item in items:
        lead_time = item.lead_time_days or DEFAULT_LEAD_TIME_DAYS
        lead_time_source = (
            "supplier_terms" if item.lead_time_days else "default_estimate"
        )

        history = sorted(item.sales_history, key=lambda s: s.date)
        total_units = sum(s.units for s in history)

        if not history or total_units == 0:
            stockout_risk = (
                "critical"
                if item.current_stock <= 0
                else "medium"
                if item.current_stock <= item.reorder_level
                else "low"
            )
            results.append(
                ProductDemandForecast(
                    product_id=item.product_id,
                    sku=item.sku,
                    product_name=item.product_name,
                    category_name=item.category_name,
                    current_stock=item.current_stock,
                    avg_daily_demand=0.0,
                    expected_demand_7d=0,
                    expected_demand_30d=0,
                    days_of_stock_remaining=None,
                    lead_time_days=lead_time,
                    lead_time_source=lead_time_source,
                    suggested_reorder_qty=0,
                    suggested_reorder_date=None,
                    stockout_risk=stockout_risk,
                    insufficient_data=True,
                )
            )
            continue

        start_dt = datetime.fromisoformat(history[0].date[:10]).date()
        end_dt = max(today, datetime.fromisoformat(history[-1].date[:10]).date())
        span_days = max(1, min(30, (end_dt - start_dt).days + 1))

        cutoff = (end_dt - timedelta(days=span_days - 1)).isoformat()
        recent_units = sum(s.units for s in history if s.date[:10] >= cutoff)
        avg_daily_demand = round(recent_units / span_days, 2)

        expected_7d = int(math.ceil(avg_daily_demand * 7))
        expected_30d = int(math.ceil(avg_daily_demand * 30))

        days_remaining = (
            round(item.current_stock / avg_daily_demand, 1)
            if avg_daily_demand > 0
            else None
        )

        # Target stock covers lead time + safety coverage days
        target_stock = math.ceil(
            avg_daily_demand * (lead_time + SAFETY_COVERAGE_DAYS)
        )
        suggested_reorder_qty = max(0, target_stock - item.current_stock)

        if days_remaining is not None:
            days_until_reorder = max(0, math.floor(days_remaining - lead_time))
            reorder_date = (today + timedelta(days=days_until_reorder)).isoformat()
            if item.current_stock <= 0 or days_remaining <= lead_time:
                stockout_risk = "critical"
            elif days_remaining <= lead_time + 7 or item.current_stock <= item.reorder_level:
                stockout_risk = "high"
            else:
                stockout_risk = "low"
        else:
            reorder_date = None
            stockout_risk = "low"

        results.append(
            ProductDemandForecast(
                product_id=item.product_id,
                sku=item.sku,
                product_name=item.product_name,
                category_name=item.category_name,
                current_stock=item.current_stock,
                avg_daily_demand=avg_daily_demand,
                expected_demand_7d=expected_7d,
                expected_demand_30d=expected_30d,
                days_of_stock_remaining=days_remaining,
                lead_time_days=lead_time,
                lead_time_source=lead_time_source,
                suggested_reorder_qty=suggested_reorder_qty,
                suggested_reorder_date=reorder_date,
                stockout_risk=stockout_risk,
                insufficient_data=len(history) < 3,
            )
        )

    return InventoryForecastResponse(
        company_id=company_id,
        model_version=MODEL_VERSION,
        prediction_timestamp=now_utc.isoformat(),
        disclaimer=DISCLAIMER_TEXT,
        items=results,
    )
