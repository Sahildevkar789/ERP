from datetime import date, timedelta
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app

client = TestClient(app)
SECRET = get_settings().ai_service_secret
HEADERS = {"X-AI-Service-Secret": SECRET}


def test_ai_health_and_auth_guard():
    health = client.get("/api/ai/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    unauth = client.post(
        "/api/ai/forecast/sales",
        json={"company_id": "comp_1", "daily_sales": []},
    )
    assert unauth.status_code == 401


def test_sales_forecast_insufficient_data_uses_honest_baseline():
    today = date.today()
    daily_sales = [
        {
            "date": (today - timedelta(days=5 - i)).isoformat(),
            "revenue_paise": 100000 + i * 5000,
            "orders": 4,
            "units": 10,
        }
        for i in range(5)
    ]

    res = client.post(
        "/api/ai/forecast/sales",
        headers=HEADERS,
        json={"company_id": "comp_1", "horizon_days": 7, "daily_sales": daily_sales},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["insufficient_data"] is True
    assert data["model_used"] == "baseline_moving_average"
    assert data["model_comparison"] == []
    assert len(data["forecast_series"]) == 7
    assert data["forecast_7d_total_paise"] > 0


def test_sales_forecast_chronological_ml_comparison_with_sufficient_data():
    start = date.today() - timedelta(days=34)
    daily_sales = [
        {
            "date": (start + timedelta(days=i)).isoformat(),
            "revenue_paise": 150000 + (i % 7) * 20000 + i * 1500,
            "orders": 5 + (i % 4),
            "units": 15 + i,
        }
        for i in range(35)
    ]

    res = client.post(
        "/api/ai/forecast/sales",
        headers=HEADERS,
        json={"company_id": "comp_ml", "horizon_days": 30, "daily_sales": daily_sales},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["insufficient_data"] is False
    assert data["history_days"] == 35
    assert len(data["forecast_series"]) == 30
    model_names = {m["model_name"] for m in data["model_comparison"]}
    assert {
        "baseline_moving_average",
        "ridge_regression",
        "xgboost_regressor",
    }.issubset(model_names)
    for metric in data["model_comparison"]:
        assert metric["mae_paise"] >= 0
        assert metric["rmse_paise"] >= 0


def test_inventory_demand_forecast_and_reorder_suggestions():
    today = date.today()
    history = [
        {
            "date": (today - timedelta(days=10 - i)).isoformat(),
            "units": 5,
            "revenue_paise": 50000,
        }
        for i in range(10)
    ]

    res = client.post(
        "/api/ai/forecast/inventory",
        headers=HEADERS,
        json={
            "company_id": "comp_inv",
            "items": [
                {
                    "product_id": "p1",
                    "sku": "SKU-1",
                    "product_name": "Green Tea Box",
                    "category_name": "Beverages",
                    "current_stock": 15,
                    "reorder_level": 20,
                    "minimum_stock_level": 10,
                    "lead_time_days": 5,
                    "sales_history": history,
                }
            ],
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data["items"]) == 1
    item = data["items"][0]
    assert item["avg_daily_demand"] > 0
    assert item["expected_demand_30d"] > 0
    assert item["suggested_reorder_qty"] > 0
    assert item["lead_time_source"] == "supplier_terms"


def test_business_insights_trends_and_alerts():
    today = date.today()
    rising_history = [
        {"date": (today - timedelta(days=20 - i)).isoformat(), "units": 1, "revenue_paise": 10000}
        for i in range(10)
    ] + [
        {"date": (today - timedelta(days=9 - i)).isoformat(), "units": 6, "revenue_paise": 60000}
        for i in range(10)
    ]

    res = client.post(
        "/api/ai/insights/top-products",
        headers=HEADERS,
        json={
            "company_id": "comp_ins",
            "daily_sales": [
                {
                    "date": (today - timedelta(days=7 - i)).isoformat(),
                    "revenue_paise": 100000 if i < 6 else 900000,
                    "orders": 5,
                    "units": 10,
                }
                for i in range(7)
            ],
            "items": [
                {
                    "product_id": "p1",
                    "sku": "RISE-1",
                    "product_name": "Rising Product",
                    "category_name": "Snacks",
                    "current_stock": 4,
                    "reorder_level": 10,
                    "minimum_stock_level": 5,
                    "sales_history": rising_history,
                }
            ],
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data["best_selling_products"]) == 1
    assert len(data["rising_demand_products"]) == 1
    insight_types = {ins["type"] for ins in data["insights"]}
    assert "reorder_alert" in insight_types
    assert "top_category" in insight_types
