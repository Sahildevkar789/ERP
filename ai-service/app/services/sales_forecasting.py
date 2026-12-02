from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Tuple
import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from xgboost import XGBRegressor

from app.config import get_settings
from app.schemas.forecast import (
    DailySalesPoint,
    ForecastPoint,
    ModelMetricItem,
    SalesForecastResponse,
)

MODEL_VERSION = "sales-forecaster-v1.0"
MIN_ML_HISTORY_DAYS = 14
DISCLAIMER_TEXT = (
    "Forecasts are statistical/ML estimates derived from historical company sales "
    "and should be used as decision support rather than guaranteed future outcomes."
)


def _build_contiguous_daily_frame(daily_sales: List[DailySalesPoint]) -> pd.DataFrame:
    if not daily_sales:
        return pd.DataFrame(columns=["date", "revenue_paise", "orders", "units"])

    raw = pd.DataFrame([p.model_dump() for p in daily_sales])
    raw["date"] = pd.to_datetime(raw["date"]).dt.normalize()
    grouped = (
        raw.groupby("date", as_index=False)[["revenue_paise", "orders", "units"]]
        .sum()
        .sort_values("date")
    )

    full_dates = pd.date_range(
        start=grouped["date"].min(), end=grouped["date"].max(), freq="D"
    )
    frame = pd.DataFrame({"date": full_dates}).merge(
        grouped, on="date", how="left"
    )
    frame[["revenue_paise", "orders", "units"]] = frame[
        ["revenue_paise", "orders", "units"]
    ].fillna(0)
    return frame


def _engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    feat = df.copy()
    feat["day_of_week"] = feat["date"].dt.dayofweek
    feat["is_weekend"] = (feat["day_of_week"] >= 5).astype(int)
    feat["day_of_month"] = feat["date"].dt.day
    feat["month"] = feat["date"].dt.month
    feat["trend_idx"] = np.arange(len(feat))
    feat["lag_1"] = feat["revenue_paise"].shift(1).bfill()
    feat["lag_7"] = feat["revenue_paise"].shift(7).bfill()
    feat["rolling_mean_7"] = (
        feat["revenue_paise"].rolling(window=7, min_periods=1).mean().shift(1).bfill()
    )
    return feat


FEATURE_COLS = [
    "day_of_week",
    "is_weekend",
    "day_of_month",
    "month",
    "trend_idx",
    "lag_1",
    "lag_7",
    "rolling_mean_7",
]


def _compute_mape(y_true: np.ndarray, y_pred: np.ndarray) -> float | None:
    mask = y_true > 0
    if not np.any(mask):
        return None
    return round(
        float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100.0),
        2,
    )


def _evaluate_models_chronologically(
    feat_df: pd.DataFrame,
) -> Tuple[str, List[ModelMetricItem], object | None]:
    split_idx = max(7, int(len(feat_df) * 0.8))
    if split_idx >= len(feat_df):
        split_idx = len(feat_df) - 3

    train_df = feat_df.iloc[:split_idx]
    val_df = feat_df.iloc[split_idx:]

    y_val = val_df["revenue_paise"].to_numpy(dtype=float)

    # 1. Baseline: 7-day moving average carried forward from end of train window
    baseline_val = float(train_df["revenue_paise"].tail(7).mean())
    baseline_preds = np.full(len(val_df), max(0.0, baseline_val))

    comparisons: List[ModelMetricItem] = [
        ModelMetricItem(
            model_name="baseline_moving_average",
            mae_paise=round(float(mean_absolute_error(y_val, baseline_preds)), 2),
            rmse_paise=round(float(root_mean_squared_error(y_val, baseline_preds)), 2),
            mape_percent=_compute_mape(y_val, baseline_preds),
        )
    ]

    X_train = train_df[FEATURE_COLS]
    y_train = train_df["revenue_paise"].to_numpy(dtype=float)
    X_val = val_df[FEATURE_COLS]

    candidates: Dict[str, object] = {
        "ridge_regression": Ridge(alpha=1.0),
        "xgboost_regressor": XGBRegressor(
            n_estimators=40,
            max_depth=3,
            learning_rate=0.1,
            subsample=0.9,
            random_state=42,
            verbosity=0,
        ),
    }

    best_name = "baseline_moving_average"
    best_rmse = comparisons[0].rmse_paise

    for name, estimator in candidates.items():
        estimator.fit(X_train, y_train)
        preds = np.clip(estimator.predict(X_val), 0.0, None)
        mae = round(float(mean_absolute_error(y_val, preds)), 2)
        rmse = round(float(root_mean_squared_error(y_val, preds)), 2)
        mape = _compute_mape(y_val, preds)
        comparisons.append(
            ModelMetricItem(
                model_name=name,
                mae_paise=mae,
                rmse_paise=rmse,
                mape_percent=mape,
            )
        )
        if rmse < best_rmse:
            best_rmse = rmse
            best_name = name

    # Refit winning ML model on full history
    if best_name == "baseline_moving_average":
        return best_name, comparisons, None

    winning_model = (
        Ridge(alpha=1.0)
        if best_name == "ridge_regression"
        else XGBRegressor(
            n_estimators=40,
            max_depth=3,
            learning_rate=0.1,
            subsample=0.9,
            random_state=42,
            verbosity=0,
        )
    )
    winning_model.fit(feat_df[FEATURE_COLS], feat_df["revenue_paise"].to_numpy(dtype=float))
    return best_name, comparisons, winning_model


def _save_model_artifact(company_id: str, model_name: str, model_obj: object) -> None:
    try:
        settings = get_settings()
        model_dir = Path(settings.model_path)
        model_dir.mkdir(parents=True, exist_ok=True)
        artifact_path = model_dir / f"{company_id}_sales_forecaster.joblib"
        joblib.dump({"model_name": model_name, "model": model_obj}, artifact_path)
    except Exception:
        # Artifact persistence failure should never block prediction delivery
        pass


def generate_sales_forecast(
    company_id: str, daily_sales: List[DailySalesPoint], horizon_days: int = 30
) -> SalesForecastResponse:
    now_utc = datetime.now(timezone.utc)
    frame = _build_contiguous_daily_frame(daily_sales)
    history_days = len(frame)

    if history_days == 0:
        return SalesForecastResponse(
            company_id=company_id,
            model_version=MODEL_VERSION,
            model_used="baseline_moving_average",
            prediction_timestamp=now_utc.isoformat(),
            insufficient_data=True,
            history_days=0,
            disclaimer=DISCLAIMER_TEXT,
            forecast_7d_total_paise=0,
            forecast_30d_total_paise=0,
            forecast_series=[],
            model_comparison=[],
        )

    last_date = frame["date"].max()
    std_dev = float(frame["revenue_paise"].std(ddof=0) or 0.0)

    # Insufficient data branch -> honest baseline without fabricated ML metrics
    if history_days < MIN_ML_HISTORY_DAYS:
        avg_rev = float(frame["revenue_paise"].tail(7).mean())
        series: List[ForecastPoint] = []
        for step in range(1, 31):
            target_date = (last_date + timedelta(days=step)).strftime("%Y-%m-%d")
            pred = max(0, int(round(avg_rev)))
            lower = max(0, int(round(avg_rev - std_dev)))
            upper = max(pred, int(round(avg_rev + std_dev)))
            series.append(
                ForecastPoint(
                    date=target_date,
                    predicted_revenue_paise=pred,
                    lower_bound_paise=lower,
                    upper_bound_paise=upper,
                )
            )

        return SalesForecastResponse(
            company_id=company_id,
            model_version=MODEL_VERSION,
            model_used="baseline_moving_average",
            prediction_timestamp=now_utc.isoformat(),
            insufficient_data=True,
            history_days=history_days,
            disclaimer=DISCLAIMER_TEXT,
            forecast_7d_total_paise=sum(p.predicted_revenue_paise for p in series[:7]),
            forecast_30d_total_paise=sum(p.predicted_revenue_paise for p in series[:30]),
            forecast_series=series[:horizon_days],
            model_comparison=[],
        )

    feat_df = _engineer_features(frame)
    best_name, comparisons, model_obj = _evaluate_models_chronologically(feat_df)
    if model_obj is not None:
        _save_model_artifact(company_id, best_name, model_obj)

    # Iterative 30-day forward forecast
    history_revenues = list(frame["revenue_paise"].to_numpy(dtype=float))
    base_idx = len(frame)
    series_30: List[ForecastPoint] = []

    for step in range(1, 31):
        target_dt = last_date + timedelta(days=step)
        if model_obj is None:
            pred_val = float(np.mean(history_revenues[-7:]))
        else:
            lag_1 = history_revenues[-1]
            lag_7 = history_revenues[-7] if len(history_revenues) >= 7 else lag_1
            roll_7 = float(np.mean(history_revenues[-7:]))
            row_features = pd.DataFrame(
                [
                    {
                        "day_of_week": target_dt.dayofweek,
                        "is_weekend": int(target_dt.dayofweek >= 5),
                        "day_of_month": target_dt.day,
                        "month": target_dt.month,
                        "trend_idx": base_idx + step - 1,
                        "lag_1": lag_1,
                        "lag_7": lag_7,
                        "rolling_mean_7": roll_7,
                    }
                ]
            )
            pred_val = float(max(0.0, model_obj.predict(row_features)[0]))

        history_revenues.append(pred_val)
        pred_int = max(0, int(round(pred_val)))
        lower_int = max(0, int(round(pred_val - std_dev)))
        upper_int = max(pred_int, int(round(pred_val + std_dev)))

        series_30.append(
            ForecastPoint(
                date=target_dt.strftime("%Y-%m-%d"),
                predicted_revenue_paise=pred_int,
                lower_bound_paise=lower_int,
                upper_bound_paise=upper_int,
            )
        )

    return SalesForecastResponse(
        company_id=company_id,
        model_version=MODEL_VERSION,
        model_used=best_name,
        prediction_timestamp=now_utc.isoformat(),
        insufficient_data=False,
        history_days=history_days,
        disclaimer=DISCLAIMER_TEXT,
        forecast_7d_total_paise=sum(p.predicted_revenue_paise for p in series_30[:7]),
        forecast_30d_total_paise=sum(p.predicted_revenue_paise for p in series_30[:30]),
        forecast_series=series_30[:horizon_days],
        model_comparison=comparisons,
    )
