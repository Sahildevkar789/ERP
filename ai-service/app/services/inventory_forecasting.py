from datetime import datetime, timedelta, timezone
from typing import Dict, List
import math

from app.schemas.forecast import (
    CategoryDemandSummary,
    InventoryForecastResponse,
    ProductDemandForecast,
    ProductInventoryInput,
)

MODEL_VERSION = "inventory-demand-v2.0"
DEFAULT_LEAD_TIME_DAYS = 7
SAFETY_COVERAGE_DAYS = 14
DISCLAIMER_TEXT = (
    "Demand and reorder recommendations are statistical estimates based on recent historical "
    "unit velocity, lead times, and configured seasonal factors. Never auto-place purchase orders without approval."
)


def forecast_inventory_demand(
    company_id: str, items: List[ProductInventoryInput]
) -> InventoryForecastResponse:
    now_utc = datetime.now(timezone.utc)
    today = now_utc.date()
    results: List[ProductDemandForecast] = []
    category_agg: Dict[str, dict] = {}

    for item in items:
        lead_time = item.lead_time_days or DEFAULT_LEAD_TIME_DAYS
        lead_time_source = (
            "supplier_terms" if item.lead_time_days else "default_estimate"
        )
        multiplier = item.seasonal_multiplier or 1.0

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
            forecast_item = ProductDemandForecast(
                product_id=item.product_id,
                sku=item.sku,
                product_name=item.product_name,
                category_name=item.category_name,
                current_stock=item.current_stock,
                avg_daily_demand=0.0,
                expected_demand_7d=0,
                expected_demand_30d=0,
                expected_demand_90d=0,
                upcoming_seasonal_demand_30d=0,
                days_of_stock_remaining=None,
                expected_stockout_date=None,
                lead_time_days=lead_time,
                lead_time_source=lead_time_source,
                suggested_reorder_qty=0,
                suggested_reorder_date=None,
                stockout_risk=stockout_risk,
                insufficient_data=True,
            )
        else:
            start_dt = datetime.fromisoformat(history[0].date[:10]).date()
            end_dt = max(today, datetime.fromisoformat(history[-1].date[:10]).date())
            span_days = max(1, min(30, (end_dt - start_dt).days + 1))

            cutoff = (end_dt - timedelta(days=span_days - 1)).isoformat()
            recent_units = sum(s.units for s in history if s.date[:10] >= cutoff)
            avg_daily_demand = round(recent_units / span_days, 2)

            expected_7d = int(math.ceil(avg_daily_demand * 7))
            expected_30d = int(math.ceil(avg_daily_demand * 30))
            expected_90d = int(math.ceil(avg_daily_demand * 90))
            seasonal_30d = int(math.ceil(avg_daily_demand * 30 * multiplier))

            days_remaining = (
                round(item.current_stock / avg_daily_demand, 1)
                if avg_daily_demand > 0
                else None
            )

            target_stock = math.ceil(
                avg_daily_demand * multiplier * (lead_time + SAFETY_COVERAGE_DAYS)
            )
            suggested_reorder_qty = max(0, target_stock - item.current_stock)

            if days_remaining is not None:
                stockout_date = (
                    today + timedelta(days=max(0, math.floor(days_remaining)))
                ).isoformat()
                days_until_reorder = max(0, math.floor(days_remaining - lead_time))
                reorder_date = (today + timedelta(days=days_until_reorder)).isoformat()
                if item.current_stock <= 0 or days_remaining <= lead_time:
                    stockout_risk = "critical"
                elif (
                    days_remaining <= lead_time + 7
                    or item.current_stock <= item.reorder_level
                ):
                    stockout_risk = "high"
                else:
                    stockout_risk = "low"
            else:
                stockout_date = None
                reorder_date = None
                stockout_risk = "low"

            forecast_item = ProductDemandForecast(
                product_id=item.product_id,
                sku=item.sku,
                product_name=item.product_name,
                category_name=item.category_name,
                current_stock=item.current_stock,
                avg_daily_demand=avg_daily_demand,
                expected_demand_7d=expected_7d,
                expected_demand_30d=expected_30d,
                expected_demand_90d=expected_90d,
                upcoming_seasonal_demand_30d=seasonal_30d,
                days_of_stock_remaining=days_remaining,
                expected_stockout_date=stockout_date,
                lead_time_days=lead_time,
                lead_time_source=lead_time_source,
                suggested_reorder_qty=suggested_reorder_qty,
                suggested_reorder_date=reorder_date,
                stockout_risk=stockout_risk,
                insufficient_data=len(history) < 3,
            )

        results.append(forecast_item)
        cat_entry = category_agg.setdefault(
            forecast_item.category_name,
            {
                "category_name": forecast_item.category_name,
                "product_count": 0,
                "total_current_stock": 0,
                "expected_demand_30d": 0,
                "expected_demand_90d": 0,
                "at_risk_products": 0,
            },
        )
        cat_entry["product_count"] += 1
        cat_entry["total_current_stock"] += forecast_item.current_stock
        cat_entry["expected_demand_30d"] += forecast_item.expected_demand_30d
        cat_entry["expected_demand_90d"] += forecast_item.expected_demand_90d
        if forecast_item.stockout_risk in ("critical", "high"):
            cat_entry["at_risk_products"] += 1

    category_summaries = [
        CategoryDemandSummary(**entry)
        for entry in sorted(
            category_agg.values(),
            key=lambda x: x["expected_demand_30d"],
            reverse=True,
        )
    ]

    return InventoryForecastResponse(
        company_id=company_id,
        model_version=MODEL_VERSION,
        prediction_timestamp=now_utc.isoformat(),
        disclaimer=DISCLAIMER_TEXT,
        items=results,
        category_summaries=category_summaries,
    )
