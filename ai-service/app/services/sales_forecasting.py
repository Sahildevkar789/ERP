from datetime import datetime, timedelta, timezone
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple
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
    ScheduledWindowInput,
)

MODEL_VERSION = "sales-forecaster-v2.0"
MIN_ML_HISTORY_DAYS = 14
ANNUAL_SEASONALITY_MIN_DAYS = 180
DISCLAIMER_TEXT = (
    "Forecasts are statistical/ML estimates derived chronologically from historical company "
    "sales, calendar seasonality, and stock/promotion signals. Never assume guaranteed revenue."
)


def _date_in_windows(target_date_str: str, windows: List[ScheduledWindowInput]) -> bool:
    if not windows:
        return False
    dt = datetime.fromisoformat(target_date_str[:10]).date()
    for w in windows:
        try:
            s = datetime.fromisoformat(w.start_date[:10]).date()
            e = datetime.fromisoformat(w.end_date[:10]).date()
        except ValueError:
            continue
        if w.is_recurring_annual:
            sm, em, dm = (s.month, s.day), (e.month, e.day), (dt.month, dt.day)
            if sm <= em:
                if sm <= dm <= em:
                    return True
            elif dm >= sm or dm <= em:
                return True
        elif s <= dt <= e:
            return True
    return False


def _build_contiguous_daily_frame(daily_sales: List[DailySalesPoint]) -> pd.DataFrame:
    cols = [
        "date",
        "revenue_paise",
        "orders",
        "units",
        "discount_paise",
        "is_festival",
        "has_promotion",
        "in_stock_ratio",
    ]
    if not daily_sales:
        return pd.DataFrame(columns=cols)

    raw = pd.DataFrame([p.model_dump() for p in daily_sales])
    raw["date"] = pd.to_datetime(raw["date"]).dt.normalize()
    grouped = raw.groupby("date", as_index=False).agg(
        {
            "revenue_paise": "sum",
            "orders": "sum",
            "units": "sum",
            "discount_paise": "sum",
            "is_festival": "max",
            "has_promotion": "max",
            "in_stock_ratio": "mean",
        }
    ).sort_values("date")

    full_dates = pd.date_range(
        start=grouped["date"].min(), end=grouped["date"].max(), freq="D"
    )
    frame = pd.DataFrame({"date": full_dates}).merge(grouped, on="date", how="left")
    frame[["revenue_paise", "orders", "units", "discount_paise", "is_festival", "has_promotion"]] = (
        frame[["revenue_paise", "orders", "units", "discount_paise", "is_festival", "has_promotion"]].fillna(0)
    )
    frame["in_stock_ratio"] = frame["in_stock_ratio"].fillna(1.0)
    return frame


def _engineer_features(df: pd.DataFrame, use_annual: bool) -> pd.DataFrame:
    feat = df.copy()
    feat["day_of_week"] = feat["date"].dt.dayofweek
    feat["is_weekend"] = (feat["day_of_week"] >= 5).astype(int)
    feat["day_of_month"] = feat["date"].dt.day
    feat["month"] = feat["date"].dt.month
    feat["week_sin"] = np.sin(2.0 * math.pi * feat["day_of_week"] / 7.0)
    feat["week_cos"] = np.cos(2.0 * math.pi * feat["day_of_week"] / 7.0)
    day_of_year = feat["date"].dt.dayofyear.to_numpy(dtype=float)
    feat["year_sin"] = np.sin(2.0 * math.pi * day_of_year / 365.25) if use_annual else 0.0
    feat["year_cos"] = np.cos(2.0 * math.pi * day_of_year / 365.25) if use_annual else 0.0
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
    "week_sin",
    "week_cos",
    "year_sin",
    "year_cos",
    "trend_idx",
    "lag_1",
    "lag_7",
    "rolling_mean_7",
    "discount_paise",
    "is_festival",
    "has_promotion",
    "in_stock_ratio",
]


def _compute_mape(y_true: np.ndarray, y_pred: np.ndarray) -> Optional[float]:
    mask = y_true > 0
    if not np.any(mask):
        return None
    return round(
        float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100.0),
        2,
    )


def _compute_wape(y_true: np.ndarray, y_pred: np.ndarray) -> Optional[float]:
    total_actual = float(np.sum(np.abs(y_true)))
    if total_actual <= 0.0:
        return None
    return round(float(np.sum(np.abs(y_true - y_pred)) / total_actual * 100.0), 2)


def _evaluate_models_chronologically(
    feat_df: pd.DataFrame,
) -> Tuple[str, List[ModelMetricItem], Optional[object]]:
    # Strictly chronological time-based split (never shuffled/random)
    split_idx = max(7, int(len(feat_df) * 0.8))
    if split_idx >= len(feat_df):
        split_idx = len(feat_df) - 3

    train_df = feat_df.iloc[:split_idx]
    val_df = feat_df.iloc[split_idx:]

    y_val = val_df["revenue_paise"].to_numpy(dtype=float)

    baseline_val = float(train_df["revenue_paise"].tail(7).mean())
    baseline_preds = np.full(len(val_df), max(0.0, baseline_val))

    comparisons: List[ModelMetricItem] = [
        ModelMetricItem(
            model_name="baseline_moving_average",
            mae_paise=round(float(mean_absolute_error(y_val, baseline_preds)), 2),
            rmse_paise=round(float(root_mean_squared_error(y_val, baseline_preds)), 2),
            wape_percent=_compute_wape(y_val, baseline_preds),
            mape_percent=_compute_mape(y_val, baseline_preds),
        )
    ]

    X_train = train_df[FEATURE_COLS]
    y_train = train_df["revenue_paise"].to_numpy(dtype=float)
    X_val = val_df[FEATURE_COLS]

    candidates: Dict[str, object] = {
        "ridge_regression": Ridge(alpha=1.0),
        "xgboost_regressor": XGBRegressor(
            n_estimators=50,
            max_depth=3,
            learning_rate=0.08,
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
        comparisons.append(
            ModelMetricItem(
                model_name=name,
                mae_paise=round(float(mean_absolute_error(y_val, preds)), 2),
                rmse_paise=round(float(root_mean_squared_error(y_val, preds)), 2),
                wape_percent=_compute_wape(y_val, preds),
                mape_percent=_compute_mape(y_val, preds),
            )
        )
        if comparisons[-1].rmse_paise < best_rmse:
            best_rmse = comparisons[-1].rmse_paise
            best_name = name

    if best_name == "baseline_moving_average":
        return best_name, comparisons, None

    winning_model = (
        Ridge(alpha=1.0)
        if best_name == "ridge_regression"
        else XGBRegressor(
            n_estimators=50,
            max_depth=3,
            learning_rate=0.08,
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
        pass


def generate_sales_forecast(
    company_id: str,
    daily_sales: List[DailySalesPoint],
    horizon_days: int = 30,
    upcoming_festivals: Optional[List[ScheduledWindowInput]] = None,
    upcoming_promotions: Optional[List[ScheduledWindowInput]] = None,
    stock_availability_ratio: float = 1.0,
) -> SalesForecastResponse:
    now_utc = datetime.now(timezone.utc)
    frame = _build_contiguous_daily_frame(daily_sales)
    history_days = len(frame)
    festivals = upcoming_festivals or []
    promotions = upcoming_promotions or []

    if history_days == 0:
        return SalesForecastResponse(
            company_id=company_id,
            model_version=MODEL_VERSION,
            model_used="baseline_moving_average",
            prediction_timestamp=now_utc.isoformat(),
            insufficient_data=True,
            history_days=0,
            annual_seasonality_enabled=False,
            data_sufficiency_warning=(
                "No historical daily sales found. Record completed orders to generate forecasts."
            ),
            disclaimer=DISCLAIMER_TEXT,
            forecast_7d_total_paise=0,
            forecast_30d_total_paise=0,
            forecast_90d_total_paise=0,
            forecast_series=[],
            model_comparison=[],
        )

    last_date = frame["date"].max()
    std_dev = float(frame["revenue_paise"].std(ddof=0) or 0.0)
    use_annual = history_days >= ANNUAL_SEASONALITY_MIN_DAYS

    if history_days < MIN_ML_HISTORY_DAYS:
        avg_rev = float(frame["revenue_paise"].tail(7).mean())
        series_90: List[ForecastPoint] = []
        for step in range(1, 91):
            target_dt = last_date + timedelta(days=step)
            date_str = target_dt.strftime("%Y-%m-%d")
            is_fest = _date_in_windows(date_str, festivals)
            is_promo = _date_in_windows(date_str, promotions)
            pred = max(0, int(round(avg_rev)))
            lower = max(0, int(round(avg_rev - std_dev)))
            upper = max(pred, int(round(avg_rev + std_dev)))
            series_90.append(
                ForecastPoint(
                    date=date_str,
                    predicted_revenue_paise=pred,
                    lower_bound_paise=lower,
                    upper_bound_paise=upper,
                    is_festival_window=is_fest,
                    is_promotion_window=is_promo,
                )
            )

        return SalesForecastResponse(
            company_id=company_id,
            model_version=MODEL_VERSION,
            model_used="baseline_moving_average",
            prediction_timestamp=now_utc.isoformat(),
            insufficient_data=True,
            history_days=history_days,
            annual_seasonality_enabled=False,
            data_sufficiency_warning=(
                f"Only {history_days} days of sales history available (minimum {MIN_ML_HISTORY_DAYS} days required for time-series ML evaluation). Showing moving-average baseline only."
            ),
            disclaimer=DISCLAIMER_TEXT,
            forecast_7d_total_paise=sum(p.predicted_revenue_paise for p in series_90[:7]),
            forecast_30d_total_paise=sum(p.predicted_revenue_paise for p in series_90[:30]),
            forecast_90d_total_paise=sum(p.predicted_revenue_paise for p in series_90[:90]),
            forecast_series=series_90[:horizon_days],
            model_comparison=[],
        )

    feat_df = _engineer_features(frame, use_annual=use_annual)
    best_name, comparisons, model_obj = _evaluate_models_chronologically(feat_df)
    if model_obj is not None:
        _save_model_artifact(company_id, best_name, model_obj)

    avg_discount = float(frame["discount_paise"].mean() or 0.0)
    history_revenues = list(frame["revenue_paise"].to_numpy(dtype=float))
    base_idx = len(frame)
    series_90 = []

    for step in range(1, 91):
        target_dt = last_date + timedelta(days=step)
        date_str = target_dt.strftime("%Y-%m-%d")
        is_fest = _date_in_windows(date_str, festivals)
        is_promo = _date_in_windows(date_str, promotions)

        if model_obj is None:
            pred_val = float(np.mean(history_revenues[-7:]))
        else:
            lag_1 = history_revenues[-1]
            lag_7 = history_revenues[-7] if len(history_revenues) >= 7 else lag_1
            roll_7 = float(np.mean(history_revenues[-7:]))
            doy = float(target_dt.timetuple().tm_yday)
            row_features = pd.DataFrame(
                [
                    {
                        "day_of_week": target_dt.dayofweek,
                        "is_weekend": int(target_dt.dayofweek >= 5),
                        "day_of_month": target_dt.day,
                        "month": target_dt.month,
                        "week_sin": math.sin(2.0 * math.pi * target_dt.dayofweek / 7.0),
                        "week_cos": math.cos(2.0 * math.pi * target_dt.dayofweek / 7.0),
                        "year_sin": math.sin(2.0 * math.pi * doy / 365.25) if use_annual else 0.0,
                        "year_cos": math.cos(2.0 * math.pi * doy / 365.25) if use_annual else 0.0,
                        "trend_idx": base_idx + step - 1,
                        "lag_1": lag_1,
                        "lag_7": lag_7,
                        "rolling_mean_7": roll_7,
                        "discount_paise": avg_discount,
                        "is_festival": int(is_fest),
                        "has_promotion": int(is_promo),
                        "in_stock_ratio": stock_availability_ratio,
                    }
                ]
            )
            pred_val = float(max(0.0, model_obj.predict(row_features)[0]))

        history_revenues.append(pred_val)
        horizon_scale = 1.0 + (step / 90.0) * 0.25
        pred_int = max(0, int(round(pred_val)))
        lower_int = max(0, int(round(pred_val - std_dev * horizon_scale)))
        upper_int = max(pred_int, int(round(pred_val + std_dev * horizon_scale)))

        series_90.append(
            ForecastPoint(
                date=date_str,
                predicted_revenue_paise=pred_int,
                lower_bound_paise=lower_int,
                upper_bound_paise=upper_int,
                is_festival_window=is_fest,
                is_promotion_window=is_promo,
            )
        )

    warning = (
        None
        if use_annual
        else f"Evaluated on {history_days} days of sales history; annual seasonality requires {ANNUAL_SEASONALITY_MIN_DAYS}+ days."
    )

    return SalesForecastResponse(
        company_id=company_id,
        model_version=MODEL_VERSION,
        model_used=best_name,
        prediction_timestamp=now_utc.isoformat(),
        insufficient_data=False,
        history_days=history_days,
        annual_seasonality_enabled=use_annual,
        data_sufficiency_warning=warning,
        disclaimer=DISCLAIMER_TEXT,
        forecast_7d_total_paise=sum(p.predicted_revenue_paise for p in series_90[:7]),
        forecast_30d_total_paise=sum(p.predicted_revenue_paise for p in series_90[:30]),
        forecast_90d_total_paise=sum(p.predicted_revenue_paise for p in series_90[:90]),
        forecast_series=series_90[:horizon_days],
        model_comparison=comparisons,
    )
