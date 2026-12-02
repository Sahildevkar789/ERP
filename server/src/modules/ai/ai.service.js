const mongoose = require('mongoose');
const env = require('../../config/environment');
const {
  Company,
  Order,
  Product,
  Inventory,
  Purchase,
} = require('../../models');

async function callAiService(endpointPath, payload) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${env.AI_SERVICE_URL}${endpointPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AI-Service-Secret': env.AI_SERVICE_SECRET,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`AI service responded with HTTP ${response.status}`);
    }

    const data = await response.json();
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: error.message };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function buildTenantDataset(companyId) {
  const tenantId = new mongoose.Types.ObjectId(companyId);
  const startDate = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

  const [company, orders, products, inventoryRows, recentPurchases] =
    await Promise.all([
      Company.findById(companyId).select('currency timezone').lean(),
      Order.find({
        companyId: tenantId,
        status: { $ne: 'cancelled' },
        paymentStatus: { $in: ['paid', 'partial'] },
        orderDate: { $gte: startDate },
      })
        .sort({ orderDate: 1 })
        .select('orderDate grandTotalPaise items')
        .lean(),
      Product.find({ companyId: tenantId, status: 'active' })
        .populate('categoryId', 'name')
        .select('_id name sku categoryId reorderLevel minimumStockLevel')
        .lean(),
      Inventory.find({ companyId: tenantId, status: 'active' })
        .select('productId quantityOnHand reservedQuantity reorderLevel')
        .lean(),
      Purchase.find({ companyId: tenantId, status: { $ne: 'cancelled' } })
        .populate('supplierId', 'paymentTermsDays')
        .select('items supplierId')
        .lean(),
    ]);

  const dailySalesMap = new Map();
  const productSalesMap = new Map();

  for (const order of orders) {
    const dateKey = new Date(order.orderDate).toISOString().slice(0, 10);
    const dayAgg = dailySalesMap.get(dateKey) || {
      date: dateKey,
      revenue_paise: 0,
      orders: 0,
      units: 0,
    };
    dayAgg.revenue_paise += order.grandTotalPaise || 0;
    dayAgg.orders += 1;

    for (const item of order.items || []) {
      dayAgg.units += item.quantity || 0;
      const pId = item.productId.toString();
      if (!productSalesMap.has(pId)) {
        productSalesMap.set(pId, new Map());
      }
      const prodDates = productSalesMap.get(pId);
      const prev = prodDates.get(dateKey) || {
        date: dateKey,
        units: 0,
        revenue_paise: 0,
      };
      prev.units += item.quantity || 0;
      prev.revenue_paise += item.lineTotalPaise || 0;
      prodDates.set(dateKey, prev);
    }

    dailySalesMap.set(dateKey, dayAgg);
  }

  const stockByProduct = new Map();
  for (const row of inventoryRows) {
    const pId = row.productId.toString();
    const avail = (row.quantityOnHand || 0) - (row.reservedQuantity || 0);
    stockByProduct.set(pId, (stockByProduct.get(pId) || 0) + avail);
  }

  const leadTimeByProduct = new Map();
  for (const po of recentPurchases) {
    const days = po.supplierId?.paymentTermsDays;
    if (!days || days <= 0) continue;
    for (const item of po.items || []) {
      leadTimeByProduct.set(item.productId.toString(), Math.min(30, days));
    }
  }

  const items = products.map((p) => {
    const pId = p._id.toString();
    const historyMap = productSalesMap.get(pId);
    return {
      product_id: pId,
      sku: p.sku,
      product_name: p.name,
      category_name: p.categoryId?.name || 'Uncategorized',
      current_stock: stockByProduct.get(pId) || 0,
      reorder_level: p.reorderLevel ?? 10,
      minimum_stock_level: p.minimumStockLevel ?? 5,
      lead_time_days: leadTimeByProduct.get(pId) || null,
      sales_history: historyMap ? Array.from(historyMap.values()) : [],
    };
  });

  return {
    companyId,
    currency: company?.currency || 'INR',
    daily_sales: Array.from(dailySalesMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    items,
  };
}

function buildSalesFallback(companyId, dailySales, horizonDays) {
  const nowIso = new Date().toISOString();
  const historyDays = dailySales.length;
  const recent = dailySales.slice(-7);
  const avg =
    recent.length > 0
      ? Math.round(
          recent.reduce((sum, d) => sum + d.revenue_paise, 0) / recent.length
        )
      : 0;

  const baseDate =
    historyDays > 0
      ? new Date(dailySales[dailySales.length - 1].date)
      : new Date();

  const series = [];
  if (historyDays > 0) {
    for (let i = 1; i <= horizonDays; i += 1) {
      const target = new Date(baseDate.getTime() + i * 24 * 60 * 60 * 1000);
      series.push({
        date: target.toISOString().slice(0, 10),
        predicted_revenue_paise: avg,
        lower_bound_paise: Math.max(0, Math.round(avg * 0.8)),
        upper_bound_paise: Math.round(avg * 1.2),
      });
    }
  }

  return {
    company_id: companyId,
    model_version: 'backend-baseline-fallback-v1.0',
    model_used: 'backend_baseline_fallback',
    prediction_timestamp: nowIso,
    insufficient_data: historyDays < 14,
    history_days: historyDays,
    disclaimer:
      'AI microservice unavailable; displaying deterministic backend moving-average baseline estimate.',
    forecast_7d_total_paise: series
      .slice(0, 7)
      .reduce((s, p) => s + p.predicted_revenue_paise, 0),
    forecast_30d_total_paise: series
      .slice(0, 30)
      .reduce((s, p) => s + p.predicted_revenue_paise, 0),
    forecast_series: series,
    model_comparison: [],
    fallbackUsed: true,
  };
}

function buildInventoryFallback(companyId, items) {
  const nowIso = new Date().toISOString();
  return {
    company_id: companyId,
    model_version: 'backend-baseline-fallback-v1.0',
    prediction_timestamp: nowIso,
    disclaimer:
      'AI microservice unavailable; displaying backend demand velocity estimate.',
    items: items.map((item) => {
      const totalUnits = item.sales_history.reduce((s, d) => s + d.units, 0);
      const avgDaily = Number((totalUnits / 30).toFixed(2));
      const expected30 = Math.ceil(avgDaily * 30);
      const lead = item.lead_time_days || 7;
      const daysRem =
        avgDaily > 0 ? Number((item.current_stock / avgDaily).toFixed(1)) : null;
      const target = Math.ceil(avgDaily * (lead + 14));
      return {
        product_id: item.product_id,
        sku: item.sku,
        product_name: item.product_name,
        category_name: item.category_name,
        current_stock: item.current_stock,
        avg_daily_demand: avgDaily,
        expected_demand_7d: Math.ceil(avgDaily * 7),
        expected_demand_30d: expected30,
        days_of_stock_remaining: daysRem,
        lead_time_days: lead,
        lead_time_source: item.lead_time_days
          ? 'supplier_terms'
          : 'default_estimate',
        suggested_reorder_qty: Math.max(0, target - item.current_stock),
        suggested_reorder_date: null,
        stockout_risk:
          item.current_stock <= 0
            ? 'critical'
            : item.current_stock <= item.reorder_level
              ? 'high'
              : 'low',
        insufficient_data: totalUnits === 0,
      };
    }),
    fallbackUsed: true,
  };
}

function buildInsightsFallback(companyId, items) {
  const nowIso = new Date().toISOString();
  const perf = items.map((item) => ({
    product_id: item.product_id,
    sku: item.sku,
    product_name: item.product_name,
    category_name: item.category_name,
    total_units: item.sales_history.reduce((s, d) => s + d.units, 0),
    total_revenue_paise: item.sales_history.reduce(
      (s, d) => s + d.revenue_paise,
      0
    ),
    recent_14d_units: 0,
    previous_14d_units: 0,
    trend_percent: null,
  }));

  const insights = items
    .filter((i) => i.current_stock <= i.reorder_level)
    .slice(0, 5)
    .map((i) => ({
      type: i.current_stock <= 0 ? 'stockout_risk' : 'reorder_alert',
      severity: i.current_stock <= 0 ? 'critical' : 'warning',
      title: `Low stock: ${i.product_name}`,
      description: `SKU ${i.sku} has ${i.current_stock} unit(s) remaining.`,
    }));

  return {
    company_id: companyId,
    model_version: 'backend-baseline-fallback-v1.0',
    prediction_timestamp: nowIso,
    disclaimer:
      'AI microservice unavailable; displaying backend inventory and sales summary.',
    best_selling_products: [...perf]
      .filter((p) => p.total_units > 0)
      .sort((a, b) => b.total_revenue_paise - a.total_revenue_paise)
      .slice(0, 5),
    slow_moving_products: [...perf]
      .sort((a, b) => a.total_units - b.total_units)
      .slice(0, 5),
    rising_demand_products: [],
    declining_demand_products: [],
    insights,
    fallbackUsed: true,
  };
}

async function getSalesForecast(companyId, horizonDays = 30) {
  const safeHorizon = horizonDays === 7 ? 7 : 30;
  const dataset = await buildTenantDataset(companyId);

  const aiResult = await callAiService('/api/ai/forecast/sales', {
    company_id: companyId,
    currency: dataset.currency,
    horizon_days: safeHorizon,
    daily_sales: dataset.daily_sales,
  });

  if (aiResult.ok) {
    return {
      ...aiResult.data,
      historical_series: dataset.daily_sales,
      fallbackUsed: false,
    };
  }

  return {
    ...buildSalesFallback(companyId, dataset.daily_sales, safeHorizon),
    historical_series: dataset.daily_sales,
  };
}

async function getInventoryForecast(companyId) {
  const dataset = await buildTenantDataset(companyId);

  const aiResult = await callAiService('/api/ai/forecast/inventory', {
    company_id: companyId,
    items: dataset.items,
  });

  if (aiResult.ok) {
    return { ...aiResult.data, fallbackUsed: false };
  }

  return buildInventoryFallback(companyId, dataset.items);
}

async function getBusinessInsights(companyId) {
  const dataset = await buildTenantDataset(companyId);

  const aiResult = await callAiService('/api/ai/insights/top-products', {
    company_id: companyId,
    currency: dataset.currency,
    daily_sales: dataset.daily_sales,
    items: dataset.items,
  });

  if (aiResult.ok) {
    return { ...aiResult.data, fallbackUsed: false };
  }

  return buildInsightsFallback(companyId, dataset.items);
}

module.exports = {
  getSalesForecast,
  getInventoryForecast,
  getBusinessInsights,
};
