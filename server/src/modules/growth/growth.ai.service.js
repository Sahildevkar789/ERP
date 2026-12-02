const mongoose = require('mongoose');
const env = require('../../config/environment');
const {
  Order,
  Product,
  Inventory,
  Purchase,
  MarketingCampaign,
  ForecastRun,
} = require('../../models');
const growthAnalytics = require('./growth.analytics.service');

async function callFastAiService(endpointPath, payload) {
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

function dateWithinWindow(isoDay, startDate, endDate, isRecurringAnnual = false) {
  const dt = new Date(`${isoDay}T12:00:00Z`);
  const s = new Date(startDate);
  const e = new Date(endDate);
  if (!isRecurringAnnual) {
    return dt >= s && dt <= e;
  }
  const dm = dt.getUTCMonth() * 100 + dt.getUTCDate();
  const sm = s.getUTCMonth() * 100 + s.getUTCDate();
  const em = e.getUTCMonth() * 100 + e.getUTCDate();
  if (sm <= em) return dm >= sm && dm <= em;
  return dm >= sm || dm <= em;
}

function buildFallbackSalesForecast(companyId, dailySales, horizonDays) {
  const totalDays = dailySales.length;
  const nowIso = new Date().toISOString();
  if (totalDays === 0) {
    return {
      company_id: companyId,
      model_version: 'express-fallback-v2.0',
      model_used: 'baseline_moving_average',
      prediction_timestamp: nowIso,
      insufficient_data: true,
      history_days: 0,
      annual_seasonality_enabled: false,
      data_sufficiency_warning:
        'No completed valid sales orders available to forecast.',
      disclaimer:
        'Fallback statistical baseline because FastAPI ML service was unavailable or unconfigured.',
      forecast_7d_total_paise: 0,
      forecast_30d_total_paise: 0,
      forecast_90d_total_paise: 0,
      forecast_series: [],
      model_comparison: [],
    };
  }

  const recentSlice = dailySales.slice(-7);
  const avg = Math.round(
    recentSlice.reduce((s, d) => s + d.revenue_paise, 0) / recentSlice.length
  );
  const lastDate = new Date(`${dailySales[dailySales.length - 1].date}T00:00:00Z`);
  const series90 = [];
  for (let i = 1; i <= 90; i += 1) {
    const dt = new Date(lastDate);
    dt.setUTCDate(dt.getUTCDate() + i);
    series90.push({
      date: dt.toISOString().slice(0, 10),
      predicted_revenue_paise: avg,
      lower_bound_paise: Math.max(0, Math.round(avg * 0.75)),
      upper_bound_paise: Math.round(avg * 1.25),
      is_festival_window: false,
      is_promotion_window: false,
    });
  }

  return {
    company_id: companyId,
    model_version: 'express-fallback-v2.0',
    model_used: 'baseline_moving_average',
    prediction_timestamp: nowIso,
    insufficient_data: totalDays < 14,
    history_days: totalDays,
    annual_seasonality_enabled: false,
    data_sufficiency_warning:
      'AI microservice unreachable; displaying honest 7-day moving-average baseline.',
    disclaimer:
      'Statistical baseline estimate generated locally because external AI forecasting service was unreachable.',
    forecast_7d_total_paise: series90.slice(0, 7).reduce((s, x) => s + x.predicted_revenue_paise, 0),
    forecast_30d_total_paise: series90.slice(0, 30).reduce((s, x) => s + x.predicted_revenue_paise, 0),
    forecast_90d_total_paise: series90.slice(0, 90).reduce((s, x) => s + x.predicted_revenue_paise, 0),
    forecast_series: series90.slice(0, horizonDays),
    model_comparison: [],
  };
}

async function getGrowthSalesForecast(
  companyId,
  actorId,
  { horizon = 30, categoryId = null, productId = null } = {}
) {
  const tenantId = new mongoose.Types.ObjectId(companyId);
  const lookbackStart = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);

  const [orders, events, campaigns, products, inventoryRows] = await Promise.all([
    growthAnalytics.fetchValidOrdersWithNetAmounts(companyId, lookbackStart, new Date()),
    growthAnalytics.listBusinessEvents(companyId),
    MarketingCampaign.find({
      companyId: tenantId,
      status: { $in: ['active', 'scheduled', 'completed'] },
    })
      .select('name startDate endDate')
      .lean(),
    Product.find({ companyId: tenantId, status: 'active' })
      .select('_id categoryId sellingPricePaise')
      .lean(),
    Inventory.find({ companyId: tenantId, status: 'active' })
      .select('productId quantityOnHand reservedQuantity')
      .lean(),
  ]);

  const productMap = new Map(products.map((p) => [p._id.toString(), p]));
  let totalProducts = products.length;
  let inStockProducts = 0;
  const stockByProduct = new Map();
  for (const row of inventoryRows) {
    const key = row.productId.toString();
    stockByProduct.set(
      key,
      (stockByProduct.get(key) || 0) + ((row.quantityOnHand || 0) - (row.reservedQuantity || 0))
    );
  }
  for (const prod of products) {
    if ((stockByProduct.get(prod._id.toString()) || 0) > 0) inStockProducts += 1;
  }
  const stockAvailabilityRatio =
    totalProducts > 0 ? Number((inStockProducts / totalProducts).toFixed(2)) : 1.0;

  const dailyMap = new Map();
  for (const ord of orders) {
    let matchedRev = 0;
    let matchedUnits = 0;
    let matchedDiscount = 0;
    let orderGrossLines = 0;

    for (const item of ord.items || []) {
      orderGrossLines += item.lineTotalPaise || 0;
      const pId = item.productId.toString();
      const catId = productMap.get(pId)?.categoryId?.toString() || 'uncategorized';
      if (productId && pId !== productId) continue;
      if (categoryId && catId !== categoryId) continue;
      matchedRev += item.lineTotalPaise || 0;
      matchedUnits += item.quantity || 0;
      matchedDiscount += item.discountPaise || 0;
    }

    if ((productId || categoryId) && matchedUnits === 0) continue;

    const ratio =
      productId || categoryId
        ? orderGrossLines > 0
          ? matchedRev / orderGrossLines
          : 0
        : 1;
    const effectiveRevenue = Math.round(ord.netGrandTotalPaise * ratio);

    const dayKey = new Date(ord.orderDate).toISOString().slice(0, 10);
    const isFestival = events.some((ev) =>
      dateWithinWindow(dayKey, ev.startDate, ev.endDate, ev.isRecurringAnnual)
    )
      ? 1
      : 0;
    const hasPromotion = campaigns.some((c) =>
      dateWithinWindow(dayKey, c.startDate, c.endDate, false)
    )
      ? 1
      : 0;

    const prev = dailyMap.get(dayKey) || {
      date: dayKey,
      revenue_paise: 0,
      orders: 0,
      units: 0,
      discount_paise: 0,
      is_festival: 0,
      has_promotion: 0,
      in_stock_ratio: stockAvailabilityRatio,
    };
    prev.revenue_paise += effectiveRevenue;
    prev.orders += 1;
    prev.units += matchedUnits;
    prev.discount_paise += matchedDiscount;
    prev.is_festival = Math.max(prev.is_festival, isFestival);
    prev.has_promotion = Math.max(prev.has_promotion, hasPromotion);
    dailyMap.set(dayKey, prev);
  }

  const dailySales = Array.from(dailyMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const aiResult = await callFastAiService('/api/ai/forecast/sales', {
    company_id: companyId,
    horizon_days: horizon,
    daily_sales: dailySales,
    upcoming_festivals: events.map((ev) => ({
      name: ev.name,
      start_date: new Date(ev.startDate).toISOString().slice(0, 10),
      end_date: new Date(ev.endDate).toISOString().slice(0, 10),
      expected_lift_percent: ev.expectedLiftPercent || 0,
      is_recurring_annual: Boolean(ev.isRecurringAnnual),
    })),
    upcoming_promotions: campaigns.map((c) => ({
      name: c.name,
      start_date: new Date(c.startDate).toISOString().slice(0, 10),
      end_date: new Date(c.endDate).toISOString().slice(0, 10),
      expected_lift_percent: 0,
      is_recurring_annual: false,
    })),
    stock_availability_ratio: stockAvailabilityRatio,
  });

  const payload = aiResult.ok
    ? aiResult.data
    : buildFallbackSalesForecast(companyId, dailySales, horizon);

  const winningMetrics = (payload.model_comparison || []).find(
    (m) => m.model_name === payload.model_used
  );

  await ForecastRun.create({
    companyId: tenantId,
    forecastType: 'sales',
    horizonDays: horizon,
    modelVersion: payload.model_version,
    modelUsed: payload.model_used,
    historyDays: payload.history_days || 0,
    insufficientData: Boolean(payload.insufficient_data),
    dataSufficiencyWarning: payload.data_sufficiency_warning || '',
    metricsSummary: {
      maePaise: winningMetrics?.mae_paise ?? null,
      rmsePaise: winningMetrics?.rmse_paise ?? null,
      wapePercent: winningMetrics?.wape_percent ?? null,
      mapePercent: winningMetrics?.mape_percent ?? null,
    },
    fallbackUsed: !aiResult.ok,
    requestedBy: actorId || null,
  });

  return {
    ...payload,
    horizon_days: horizon,
    historical_series: dailySales,
    fallbackUsed: !aiResult.ok,
  };
}

async function getProductDemandForecast(companyId, actorId, { categoryId = null } = {}) {
  const tenantId = new mongoose.Types.ObjectId(companyId);
  const startDate = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

  const [orders, products, inventoryRows, purchases, seasonal] = await Promise.all([
    growthAnalytics.fetchValidOrdersWithNetAmounts(companyId, startDate, new Date()),
    Product.find({
      companyId: tenantId,
      status: 'active',
      ...(categoryId && { categoryId }),
    })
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
    growthAnalytics.computeSeasonalAnalysis(companyId),
  ]);

  const productSalesMap = new Map();
  for (const ord of orders) {
    const dayKey = new Date(ord.orderDate).toISOString().slice(0, 10);
    for (const item of ord.items || []) {
      const pId = item.productId.toString();
      if (!productSalesMap.has(pId)) productSalesMap.set(pId, new Map());
      const map = productSalesMap.get(pId);
      const prev = map.get(dayKey) || { date: dayKey, units: 0, revenue_paise: 0 };
      prev.units += item.quantity || 0;
      prev.revenue_paise += item.lineTotalPaise || 0;
      map.set(dayKey, prev);
    }
  }

  const stockByProduct = new Map();
  for (const row of inventoryRows) {
    const pId = row.productId.toString();
    const avail = (row.quantityOnHand || 0) - (row.reservedQuantity || 0);
    stockByProduct.set(pId, (stockByProduct.get(pId) || 0) + avail);
  }

  const leadTimeByProduct = new Map();
  for (const po of purchases) {
    const days = po.supplierId?.paymentTermsDays;
    if (!days || days <= 0) continue;
    for (const item of po.items || []) {
      leadTimeByProduct.set(item.productId.toString(), Math.min(30, days));
    }
  }

  const upcomingSeasonalLift = (seasonal.upcomingOpportunities || []).reduce(
    (maxLift, ev) => Math.max(maxLift, Number(ev.expectedLiftPercent || 0)),
    0
  );
  const seasonalMultiplier = Number(
    Math.min(3.0, Math.max(1.0, 1 + upcomingSeasonalLift / 100)).toFixed(2)
  );

  const itemsInput = products.map((p) => {
    const pId = p._id.toString();
    const map = productSalesMap.get(pId);
    return {
      product_id: pId,
      sku: p.sku,
      product_name: p.name,
      category_name: p.categoryId?.name || 'Uncategorized',
      current_stock: stockByProduct.get(pId) || 0,
      reorder_level: p.reorderLevel ?? 10,
      minimum_stock_level: p.minimumStockLevel ?? 5,
      lead_time_days: leadTimeByProduct.get(pId) || null,
      seasonal_multiplier: seasonalMultiplier,
      sales_history: map
        ? Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date))
        : [],
    };
  });

  const aiResult = await callFastAiService('/api/ai/forecast/inventory', {
    company_id: companyId,
    items: itemsInput,
  });

  let responsePayload;
  if (aiResult.ok) {
    responsePayload = aiResult.data;
  } else {
    const today = new Date();
    const fallbackItems = itemsInput.map((item) => {
      const units = item.sales_history.reduce((s, h) => s + h.units, 0);
      const avg = Number((units / 30).toFixed(2));
      const daysLeft = avg > 0 ? Number((item.current_stock / avg).toFixed(1)) : null;
      const lead = item.lead_time_days || 7;
      const stockoutDate =
        daysLeft !== null
          ? new Date(today.getTime() + Math.floor(daysLeft) * 86400000)
              .toISOString()
              .slice(0, 10)
          : null;
      return {
        product_id: item.product_id,
        sku: item.sku,
        product_name: item.product_name,
        category_name: item.category_name,
        current_stock: item.current_stock,
        avg_daily_demand: avg,
        expected_demand_7d: Math.ceil(avg * 7),
        expected_demand_30d: Math.ceil(avg * 30),
        expected_demand_90d: Math.ceil(avg * 90),
        upcoming_seasonal_demand_30d: Math.ceil(avg * 30 * seasonalMultiplier),
        days_of_stock_remaining: daysLeft,
        expected_stockout_date: stockoutDate,
        lead_time_days: lead,
        lead_time_source: item.lead_time_days ? 'supplier_terms' : 'default_estimate',
        suggested_reorder_qty: Math.max(0, Math.ceil(avg * seasonalMultiplier * (lead + 14)) - item.current_stock),
        suggested_reorder_date: daysLeft !== null ? today.toISOString().slice(0, 10) : null,
        stockout_risk:
          item.current_stock <= 0 || (daysLeft !== null && daysLeft <= lead)
            ? 'critical'
            : item.current_stock <= item.reorder_level
              ? 'high'
              : 'low',
        insufficient_data: item.sales_history.length < 3,
      };
    });

    responsePayload = {
      company_id: companyId,
      model_version: 'express-inventory-fallback-v2.0',
      prediction_timestamp: new Date().toISOString(),
      disclaimer:
        'Statistical fallback estimate because AI microservice was unreachable. Purchase orders must always be reviewed and approved by authorized users.',
      items: fallbackItems,
      category_summaries: [],
    };
  }

  await ForecastRun.create({
    companyId: tenantId,
    forecastType: 'products',
    horizonDays: 90,
    modelVersion: responsePayload.model_version,
    modelUsed: aiResult.ok ? 'velocity_leadtime_seasonal_v2' : 'express_fallback',
    historyDays: orders.length,
    insufficientData: responsePayload.items.every((i) => i.insufficient_data),
    fallbackUsed: !aiResult.ok,
    requestedBy: actorId || null,
  });

  return {
    ...responsePayload,
    autoPurchaseOrdersEnabled: false,
    approvalNote:
      'Recommendations link to Procurement & Inventory for human approval; automatic PO placement is disabled.',
    upcomingEventsCount: (seasonal.upcomingOpportunities || []).length,
    seasonalMultiplierApplied: seasonalMultiplier,
    fallbackUsed: !aiResult.ok,
  };
}

async function generateRecommendations(companyId, actorId) {
  const [salesAnalytics, seasonal, demand, campaignData] = await Promise.all([
    growthAnalytics.computeSalesAnalytics(companyId, { range: '30d' }),
    growthAnalytics.computeSeasonalAnalysis(companyId),
    getProductDemandForecast(companyId, actorId),
    growthAnalytics.listCampaigns(companyId),
  ]);

  const recommendations = [];
  const periodLabel = `${salesAnalytics.filters.from.slice(0, 10)} to ${salesAnalytics.filters.to.slice(0, 10)}`;

  // 1. Pre-festival / stockout risk recommendations grounded in demand forecast
  const atRiskItems = (demand.items || []).filter(
    (item) =>
      (item.stockout_risk === 'critical' || item.stockout_risk === 'high') &&
      item.suggested_reorder_qty > 0
  );

  if (atRiskItems.length > 0) {
    const nextEvent = (seasonal.upcomingOpportunities || [])[0];
    const topSkuList = atRiskItems
      .slice(0, 3)
      .map(
        (i) =>
          `${i.product_name} (${i.sku}: ${i.current_stock} on hand, est. ${i.days_of_stock_remaining ?? 0}d left)`
      )
      .join('; ');

    recommendations.push({
      id: 'rec-stockout-risk',
      category: 'Inventory & Reorder',
      severity: atRiskItems.some((i) => i.stockout_risk === 'critical')
        ? 'critical'
        : 'warning',
      title: nextEvent
        ? `${atRiskItems.length} product(s) risk running out before ${nextEvent.name}`
        : `${atRiskItems.length} product(s) are approaching stockout`,
      evidence: topSkuList,
      relevantPeriod: nextEvent
        ? `Upcoming window: ${new Date(nextEvent.startDate).toISOString().slice(0, 10)}`
        : periodLabel,
      reason:
        'Projected daily sales velocity combined with supplier lead time exceeds current warehouse stock.',
      confidenceOrLimitation: atRiskItems.every((i) => i.insufficient_data)
        ? 'Low confidence — limited historical sales velocity days; verify stock physically before approving PO.'
        : `Derived from 90-day product sales history and lead times (seasonal multiplier ${demand.seasonalMultiplierApplied}x).`,
      suggestedAction:
        'Review suggested reorder quantities on the Purchases / Inventory page and submit a Draft PO for manager approval.',
      actionRoute: '/purchases',
    });
  }

  // 2. Campaign efficiency recommendations (high clicks, low conversion or low ROAS)
  for (const camp of campaignData.campaigns || []) {
    const m = camp.metrics;
    if (m.clicks >= 20 && m.conversionRatePercent !== null && m.conversionRatePercent < 1.5) {
      recommendations.push({
        id: `rec-camp-conv-${camp.id}`,
        category: 'Marketing Efficiency',
        severity: 'warning',
        title: `Campaign "${camp.name}" has high clicks (${m.clicks}) but low conversion rate (${m.conversionRatePercent}%)`,
        evidence: `${m.clicks} clicks resulted in ${m.ordersCount} valid order(s), spend ₹${(m.spendPaise / 100).toFixed(2)}.`,
        relevantPeriod: `${new Date(camp.startDate).toISOString().slice(0, 10)} to ${new Date(camp.endDate).toISOString().slice(0, 10)}`,
        reason:
          'Traffic engagement is healthy relative to impressions, indicating friction after click (landing offer, pricing, or UTM checkout tagging).',
        confidenceOrLimitation:
          'Uses manually recorded click/spend snapshots plus UTM-tagged non-cancelled/non-refunded ERP orders; un-tagged walk-in conversions are not counted.',
        suggestedAction:
          'Verify UTM parameters are passed on checkout orders and review offer messaging before increasing budget.',
        actionRoute: '/growth/campaign-performance',
      });
    } else if (m.spendPaise > 0 && m.roas !== null && m.roas < 1.0 && m.manualEntryCount > 0) {
      recommendations.push({
        id: `rec-camp-roas-${camp.id}`,
        category: 'Marketing ROAS',
        severity: 'warning',
        title: `Campaign "${camp.name}" is currently below 1.0x ROAS (${m.roas}x)`,
        evidence: `Attributed revenue ₹${(m.attributedRevenuePaise / 100).toFixed(2)} vs spend ₹${(m.spendPaise / 100).toFixed(2)}.`,
        relevantPeriod: `${new Date(camp.startDate).toISOString().slice(0, 10)} to ${new Date(camp.endDate).toISOString().slice(0, 10)}`,
        reason:
          'Ad spend currently exceeds valid non-refunded attributed revenue for this campaign.',
        confidenceOrLimitation:
          'Only includes manually entered metrics and last-touch UTM orders.',
        suggestedAction:
          'Pause or reallocate budget toward higher-ROAS channels or promote higher-margin bundles.',
        actionRoute: '/growth/campaigns',
      });
    }
  }

  // 3. Seasonal category opportunity grounded in company historical data
  if ((seasonal.seasonalCategoryPerformance || []).length > 0 && seasonal.totalHistoricalOrdersAnalyzed >= 5) {
    const topCatSeason = seasonal.seasonalCategoryPerformance[0];
    recommendations.push({
      id: 'rec-seasonal-category',
      category: 'Seasonal Opportunity',
      severity: 'info',
      title: `Category "${topCatSeason.categoryName}" leads during ${topCatSeason.season} season`,
      evidence: `₹${(topCatSeason.revenuePaise / 100).toFixed(2)} across ${topCatSeason.units} unit(s) recorded in ${topCatSeason.season}.`,
      relevantPeriod: 'Historical company order window (up to 24 months)',
      reason:
        'Customer purchasing concentration for this category is highest within this seasonal window.',
      confidenceOrLimitation:
        seasonal.dataSufficiencyWarning || 'Derived from verified non-cancelled, non-test company orders.',
      suggestedAction:
        'Plan targeted promotions and safety stock buffers for this category ahead of the next seasonal cycle.',
      actionRoute: '/growth/seasonal',
    });
  }

  // 4. Period-over-period declining sales alert (if prev period had real sales and dropped >= 15%)
  if (
    salesAnalytics.kpis.revenueGrowthPercent !== null &&
    salesAnalytics.kpis.revenueGrowthPercent <= -15
  ) {
    recommendations.push({
      id: 'rec-rev-decline',
      category: 'Revenue Trend',
      severity: 'warning',
      title: `Valid sales revenue declined by ${Math.abs(salesAnalytics.kpis.revenueGrowthPercent)}% vs previous 30-day period`,
      evidence: `Current: ₹${(salesAnalytics.kpis.totalSalesPaise / 100).toFixed(2)} vs Previous: ₹${(salesAnalytics.kpis.previousPeriodSalesPaise / 100).toFixed(2)}.`,
      relevantPeriod: periodLabel,
      reason:
        'Order volume or average basket value decreased compared with the preceding equal-length period.',
      confidenceOrLimitation:
        'Excludes cancelled orders, refunded orders, and test orders.',
      suggestedAction:
        'Inspect top slow-moving SKUs in Sales Trends and launch a targeted WhatsApp/Email retention campaign.',
      actionRoute: '/growth/sales-trends',
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    recommendations,
    dataScopeNote:
      'Every recommendation reflects verified non-cancelled, non-refunded company transactions, active inventory balances, and recorded campaign snapshots. No external platform guesses are fabricated.',
  };
}

function getExternalIntegrationStatus() {
  const ga4Configured = Boolean(process.env.GA4_PROPERTY_ID && process.env.GA4_CLIENT_EMAIL);
  const googleAdsConfigured = Boolean(process.env.GOOGLE_ADS_DEVELOPER_TOKEN && process.env.GOOGLE_ADS_CUSTOMER_ID);
  const metaAdsConfigured = Boolean(process.env.META_ADS_ACCESS_TOKEN && process.env.META_AD_ACCOUNT_ID);
  const emailConfigured = env.EMAIL_TRANSPORT === 'smtp' && Boolean(env.SMTP_HOST);

  return {
    manualAttributionActive: true,
    utmTrackingActive: true,
    connectors: [
      {
        key: 'ga4',
        name: 'Google Analytics 4',
        category: 'Web & Traffic Analytics',
        connected: ga4Configured,
        status: ga4Configured ? 'configured' : 'not_configured',
        currentMode: 'manual_metrics_and_utm',
        requiredEnvVars: ['GA4_PROPERTY_ID', 'GA4_CLIENT_EMAIL', 'GA4_PRIVATE_KEY'],
        description:
          'Future OAuth/Service-Account connector for automated sessions, landing page traffic, and assisted conversion sync.',
      },
      {
        key: 'google_ads',
        name: 'Google Ads',
        category: 'Paid Search & Shopping',
        connected: googleAdsConfigured,
        status: googleAdsConfigured ? 'configured' : 'not_configured',
        currentMode: 'manual_metrics_and_utm',
        requiredEnvVars: ['GOOGLE_ADS_DEVELOPER_TOKEN', 'GOOGLE_ADS_CUSTOMER_ID', 'GOOGLE_ADS_REFRESH_TOKEN'],
        description:
          'Future API sync for daily ad spend, impressions, clicks, and gclid/UTM reconciliation.',
      },
      {
        key: 'meta_ads',
        name: 'Meta Ads (Instagram & Facebook)',
        category: 'Paid Social',
        connected: metaAdsConfigured,
        status: metaAdsConfigured ? 'configured' : 'not_configured',
        currentMode: 'manual_metrics_and_utm',
        requiredEnvVars: ['META_ADS_ACCESS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PIXEL_ID'],
        description:
          'Future Marketing API sync for Instagram/Facebook campaign spend, reach, CTR, and ROAS.',
      },
      {
        key: 'email_marketing',
        name: 'Email Marketing Providers',
        category: 'Lifecycle & CRM Campaigns',
        connected: emailConfigured,
        status: emailConfigured ? 'smtp_configured' : 'not_configured',
        currentMode: 'manual_metrics_and_utm',
        requiredEnvVars: ['EMAIL_TRANSPORT', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'],
        description:
          'Supports SMTP transactional campaigns today and future Mailchimp/Klaviyo/Resend audience webhook events.',
      },
    ],
  };
}

module.exports = {
  getGrowthSalesForecast,
  getProductDemandForecast,
  generateRecommendations,
  getExternalIntegrationStatus,
};
