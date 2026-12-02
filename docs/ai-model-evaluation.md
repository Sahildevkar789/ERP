# RetailFlow ERP — AI/ML Model Evaluation & Design

## Overview

The Python FastAPI AI service (`ai-service/`) runs independently from the Express backend and has **no direct database access**. The Express backend queries tenant-scoped data strictly using `req.user.companyId` and transmits sanitized, structured datasets to the AI service authenticated via `X-AI-Service-Secret`.

## 1. Sales Forecasting (`sales-forecaster-v1.0`)

- **Features Engineered**:
  - Calendar signals: `day_of_week`, `is_weekend`, `day_of_month`, `month`, `trend_idx`
  - Autoregressive lags: `lag_1`, `lag_7`, `rolling_mean_7`
- **Chronological Validation (No Random Splitting)**:
  - Time-series records are sorted chronologically and split `80%` train (earliest observations) / `20%` validation (most recent observations).
- **Models Compared**:
  1. `baseline_moving_average` (7-day trailing average)
  2. `ridge_regression` (`sklearn.linear_model.Ridge`)
  3. `xgboost_regressor` (`xgboost.XGBRegressor`)
- **Evaluation Metrics**:
  - `MAE` (Mean Absolute Error, in paise)
  - `RMSE` (Root Mean Squared Error, in paise) — used to select the best candidate on the chronological holdout
  - `MAPE` (Mean Absolute Percentage Error, computed on non-zero actual days)
- **Insufficient Data & Fallback Policy**:
  - When fewer than `14` days of contiguous daily sales exist, the service flags `insufficient_data: true`, suppresses fabricated accuracy metrics (`model_comparison: []`), and returns a clearly labelled `baseline_moving_average` estimate.
  - When the FastAPI service is unreachable from Express, Express executes a deterministic `backend_baseline_fallback` and marks `fallbackUsed: true`.

## 2. Inventory Demand Forecasting (`inventory-demand-v1.0`)

- Estimates `avg_daily_demand` from recent historical sales units (`<= 30` day window).
- Computes `expected_demand_7d`, `expected_demand_30d`, `days_of_stock_remaining`, `suggested_reorder_qty` (covering `lead_time_days + 14` safety days), and `suggested_reorder_date`.
- Uses supplier `paymentTermsDays` or configured lead time when available (`supplier_terms`), otherwise falls back to a clearly labelled `default_estimate` (`7` days).

## 3. Product Performance & Business Insights (`business-insights-v1.0`)

- Compares recent 14-day unit velocity vs prior 14-day unit velocity to classify rising and declining demand (`> +15%` / `< -15%`).
- Surfaces out-of-stock/reorder alerts, top-performing categories, and daily sales anomalies (`|z-score| >= 2.0`).
