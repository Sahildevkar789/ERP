from datetime import date, timedelta
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app

client = TestClient(app)


def _headers():
    return {"X-AI-Service-Secret": get_settings().ai_service_secret}


def test_growth_90_day_sales_forecast_with_wape_and_events():
    start = date(2026, 1, 1)
    daily_sales = [
        {
            "date": (start + timedelta(days=idx)).isoformat(),
            "revenue_paise": 100000 + (idx % 7) * 15000 + idx * 500,
            "orders": 5 + (idx % 4),
            "units": 12 + (idx % 5),
            "discount_paise": 2000 if idx % 5 == 0 else 0,
            "is_festival": 1 if idx in (14, 15, 16) else 0,
            "has_promotion": 1 if idx % 7 == 6 else 0,
            "in_stock_ratio": 0.95,
        }
        for idx in range(45)
    ]

    last_day = start + timedelta(days=44)
    fest_start = (last_day + timedelta(days=3)).isoformat()
    fest_end = (last_day + timedelta(days=6)).isoformat()

    res = client.post(
        "/api/ai/forecast/sales",
        headers=_headers(),
        json={
            "company_id": "comp_growth_1",
            "horizon_days": 90,
            "daily_sales": daily_sales,
            "upcoming_festivals": [
                {
                    "name": "Holi Festival",
                    "start_date": fest_start,
                    "end_date": fest_end,
                    "expected_lift_percent": 25.0,
                    "is_recurring_annual": False,
                }
            ],
            "upcoming_promotions": [],
            "stock_availability_ratio": 0.92,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert len(body["forecast_series"]) == 90
    assert body["forecast_90d_total_paise"] >= body["forecast_30d_total_paise"] >= body["forecast_7d_total_paise"]
    assert body["annual_seasonality_enabled"] is False
    assert "annual seasonality requires" in body["data_sufficiency_warning"]
    assert any(m["wape_percent"] is not None for m in body["model_comparison"])
    assert any(p["is_festival_window"] for p in body["forecast_series"])


def test_growth_annual_seasonality_enables_with_180_plus_days():
    start = date(2025, 6, 1)
    daily_sales = [
        {
            "date": (start + timedelta(days=idx)).isoformat(),
            "revenue_paise": 90000 + (idx % 30) * 1000,
            "orders": 4,
            "units": 10,
        }
        for idx in range(190)
    ]
    res = client.post(
        "/api/ai/forecast/sales",
        headers=_headers(),
        json={"company_id": "comp_growth_annual", "horizon_days": 30, "daily_sales": daily_sales},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["annual_seasonality_enabled"] is True
    assert body["data_sufficiency_warning"] is None


def test_growth_inventory_demand_90d_and_category_summaries():
    today = date.today()
    history = [
        {
            "date": (today - timedelta(days=9 - i)).isoformat(),
            "units": 4,
            "revenue_paise": 80000,
        }
        for i in range(10)
    ]
    res = client.post(
        "/api/ai/forecast/inventory",
        headers=_headers(),
        json={
            "company_id": "comp_growth_inv",
            "items": [
                {
                    "product_id": "p1",
                    "sku": "GROW-1",
                    "product_name": "Summer Juice",
                    "category_name": "Beverages",
                    "current_stock": 20,
                    "reorder_level": 25,
                    "minimum_stock_level": 10,
                    "lead_time_days": 7,
                    "seasonal_multiplier": 1.3,
                    "sales_history": history,
                }
            ],
        },
    )
    assert res.status_code == 200
    body = res.json()
    item = body["items"][0]
    assert item["expected_demand_90d"] > item["expected_demand_30d"]
    assert item["upcoming_seasonal_demand_30d"] > item["expected_demand_30d"]
    assert item["expected_stockout_date"] is not None
    assert len(body["category_summaries"]) == 1
    assert body["category_summaries"][0]["category_name"] == "Beverages"
