from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import List
import numpy as np

from app.schemas.forecast import (
    BusinessInsightItem,
    DailySalesPoint,
    InsightsResponse,
    ProductInventoryInput,
    ProductPerformanceItem,
)

MODEL_VERSION = "business-insights-v1.0"
DISCLAIMER_TEXT = (
    "Insights are generated from actual company transaction and inventory records."
)


def generate_business_insights(
    company_id: str,
    daily_sales: List[DailySalesPoint],
    items: List[ProductInventoryInput],
    currency: str = "INR",
) -> InsightsResponse:
    now_utc = datetime.now(timezone.utc)
    today = now_utc.date()
    recent_cutoff = (today - timedelta(days=14)).isoformat()
    prev_cutoff = (today - timedelta(days=28)).isoformat()

    perf_items: List[ProductPerformanceItem] = []
    category_revenues: dict[str, int] = defaultdict(int)
    insights: List[BusinessInsightItem] = []

    for item in items:
        total_units = sum(s.units for s in item.sales_history)
        total_rev = sum(s.revenue_paise for s in item.sales_history)
        category_revenues[item.category_name] += total_rev

        recent_14d = sum(
            s.units for s in item.sales_history if s.date[:10] >= recent_cutoff
        )
        prev_14d = sum(
            s.units
            for s in item.sales_history
            if prev_cutoff <= s.date[:10] < recent_cutoff
        )

        if prev_14d > 0:
            trend_pct = round(((recent_14d - prev_14d) / prev_14d) * 100.0, 1)
        elif recent_14d > 0:
            trend_pct = 100.0
        else:
            trend_pct = None

        perf_items.append(
            ProductPerformanceItem(
                product_id=item.product_id,
                sku=item.sku,
                product_name=item.product_name,
                category_name=item.category_name,
                total_units=total_units,
                total_revenue_paise=total_rev,
                recent_14d_units=recent_14d,
                previous_14d_units=prev_14d,
                trend_percent=trend_pct,
            )
        )

        if item.current_stock <= 0:
            insights.append(
                BusinessInsightItem(
                    type="stockout_risk",
                    severity="critical",
                    title=f"Out of stock: {item.product_name}",
                    description=f"SKU {item.sku} currently has {item.current_stock} units on hand.",
                )
            )
        elif item.current_stock <= item.reorder_level:
            insights.append(
                BusinessInsightItem(
                    type="reorder_alert",
                    severity="warning",
                    title=f"Approaching reorder threshold: {item.product_name}",
                    description=(
                        f"SKU {item.sku} has {item.current_stock} unit(s), at or below "
                        f"reorder level {item.reorder_level}."
                    ),
                )
            )

    best_selling = sorted(
        [p for p in perf_items if p.total_units > 0],
        key=lambda p: (p.total_revenue_paise, p.total_units),
        reverse=True,
    )[:5]

    slow_moving = sorted(
        perf_items,
        key=lambda p: (p.total_units, p.total_revenue_paise),
    )[:5]

    rising = sorted(
        [p for p in perf_items if p.trend_percent is not None and p.trend_percent > 15],
        key=lambda p: p.trend_percent or 0.0,
        reverse=True,
    )[:5]

    declining = sorted(
        [p for p in perf_items if p.trend_percent is not None and p.trend_percent < -15],
        key=lambda p: p.trend_percent or 0.0,
    )[:5]

    if category_revenues:
        top_cat, top_cat_rev = max(category_revenues.items(), key=lambda kv: kv[1])
        if top_cat_rev > 0:
            insights.append(
                BusinessInsightItem(
                    type="top_category",
                    severity="info",
                    title=f"Top performing category: {top_cat}",
                    description=(
                        f"{top_cat} leads revenue with {currency} "
                        f"{top_cat_rev / 100:,.2f} in recorded sales."
                    ),
                )
            )

    # Anomaly detection on daily sales (z-score > 2.0)
    if len(daily_sales) >= 7:
        revs = np.array([d.revenue_paise for d in daily_sales], dtype=float)
        mean_rev = float(np.mean(revs))
        std_rev = float(np.std(revs))
        if std_rev > 0:
            latest = daily_sales[-1]
            z = (latest.revenue_paise - mean_rev) / std_rev
            if abs(z) >= 2.0:
                direction = "spike" if z > 0 else "drop"
                insights.append(
                    BusinessInsightItem(
                        type="sales_anomaly",
                        severity="info" if z > 0 else "warning",
                        title=f"Unusual sales {direction} on {latest.date}",
                        description=(
                            f"Recorded {currency} {latest.revenue_paise / 100:,.2f} vs "
                            f"average {currency} {mean_rev / 100:,.2f} (z={z:.1f})."
                        ),
                    )
                )

    return InsightsResponse(
        company_id=company_id,
        model_version=MODEL_VERSION,
        prediction_timestamp=now_utc.isoformat(),
        disclaimer=DISCLAIMER_TEXT,
        best_selling_products=best_selling,
        slow_moving_products=slow_moving,
        rising_demand_products=rising,
        declining_demand_products=declining,
        insights=insights[:10],
    )
