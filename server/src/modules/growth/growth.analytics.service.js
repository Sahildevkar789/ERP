const mongoose = require('mongoose');
const ApiError = require('../../utils/ApiError');
const { escapeCsvCell } = require('../../utils/csv');
const {
  Order,
  Payment,
  Product,
  Category,
  Warehouse,
  MarketingCampaign,
  MarketingAttribution,
  BusinessEvent,
  AuditLog,
} = require('../../models');

const ATTRIBUTION_DISCLAIMER =
  'Attribution combines manually entered campaign metrics with orders tagged via last-touch utmCampaign. Test, cancelled, and fully refunded orders are excluded. Cross-device or offline view-through attribution is not inferred without external pixel APIs.';

const DEFAULT_FESTIVAL_TEMPLATES = [
  {
    name: 'Summer Retail Season',
    eventType: 'season',
    seasonTag: 'summer',
    monthStart: 3,
    dayStart: 1,
    monthEnd: 5,
    dayEnd: 31,
  },
  {
    name: 'Monsoon Season',
    eventType: 'season',
    seasonTag: 'monsoon',
    monthStart: 6,
    dayStart: 1,
    monthEnd: 9,
    dayEnd: 30,
  },
  {
    name: 'Winter Season',
    eventType: 'season',
    seasonTag: 'winter',
    monthStart: 11,
    dayStart: 15,
    monthEnd: 2,
    dayEnd: 15,
  },
  {
    name: 'Holi Festive Window',
    eventType: 'festival',
    seasonTag: 'holi',
    monthStart: 3,
    dayStart: 10,
    monthEnd: 3,
    dayEnd: 26,
  },
  {
    name: 'Eid Festive Window',
    eventType: 'festival',
    seasonTag: 'eid',
    monthStart: 4,
    dayStart: 1,
    monthEnd: 4,
    dayEnd: 15,
  },
  {
    name: 'Diwali Festive Peak',
    eventType: 'festival',
    seasonTag: 'diwali',
    monthStart: 10,
    dayStart: 15,
    monthEnd: 11,
    dayEnd: 10,
  },
  {
    name: 'Christmas Week',
    eventType: 'festival',
    seasonTag: 'christmas',
    monthStart: 12,
    dayStart: 18,
    monthEnd: 12,
    dayEnd: 26,
  },
  {
    name: 'New Year Celebration',
    eventType: 'festival',
    seasonTag: 'new_year',
    monthStart: 12,
    dayStart: 27,
    monthEnd: 1,
    dayEnd: 5,
  },
];

function resolveDateWindow(query = {}) {
  const now = new Date();
  const end =
    query.range === 'custom' && query.to
      ? new Date(query.to)
      : new Date(now);
  end.setUTCHours(23, 59, 59, 999);

  if (Number.isNaN(end.getTime())) {
    throw new ApiError(400, 'Invalid "to" date filter');
  }

  let start;
  if (query.range === 'custom' && query.from) {
    start = new Date(query.from);
    if (Number.isNaN(start.getTime())) {
      throw new ApiError(400, 'Invalid "from" date filter');
    }
    start.setUTCHours(0, 0, 0, 0);
  } else {
    start = new Date(end);
    start.setUTCHours(0, 0, 0, 0);
    if (query.range === 'today') {
      // keep start of today
    } else if (query.range === '7d') {
      start.setUTCDate(start.getUTCDate() - 6);
    } else if (query.range === '90d') {
      start.setUTCDate(start.getUTCDate() - 89);
    } else if (query.range === '12m') {
      start.setUTCFullYear(start.getUTCFullYear() - 1);
      start.setUTCDate(start.getUTCDate() + 1);
    } else {
      start.setUTCDate(start.getUTCDate() - 29);
    }
  }

  if (start > end) {
    throw new ApiError(400, 'Start date must be on or before end date');
  }

  const durationMs = Math.max(24 * 60 * 60 * 1000, end.getTime() - start.getTime() + 1);
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs + 1);

  return {
    range: query.range || '30d',
    start,
    end,
    prevStart,
    prevEnd,
  };
}

function buildValidOrderMatch(companyId, start, end) {
  const tenantId = new mongoose.Types.ObjectId(companyId);
  const match = {
    companyId: tenantId,
    status: { $ne: 'cancelled' },
    paymentStatus: { $ne: 'refunded' },
    isTest: { $ne: true },
  };
  if (start || end) {
    match.orderDate = {};
    if (start) match.orderDate.$gte = start;
    if (end) match.orderDate.$lte = end;
  }
  return match;
}

async function fetchValidOrdersWithNetAmounts(companyId, start, end) {
  const match = buildValidOrderMatch(companyId, start, end);
  const orders = await Order.find(match)
    .sort({ orderDate: 1 })
    .select(
      '_id orderNumber customerId warehouseId orderDate items grandTotalPaise paidAmountPaise paymentStatus status utmCampaign utmSource'
    )
    .lean();

  if (orders.length === 0) {
    return [];
  }

  const orderIds = orders.map((o) => o._id);
  const refunds = await Payment.aggregate([
    {
      $match: {
        companyId: new mongoose.Types.ObjectId(companyId),
        orderId: { $in: orderIds },
        type: 'refund',
        status: 'completed',
      },
    },
    {
      $group: {
        _id: '$orderId',
        refundedPaise: { $sum: '$amountPaise' },
      },
    },
  ]);
  const refundMap = new Map(refunds.map((r) => [r._id.toString(), r.refundedPaise]));

  const validOrders = [];
  for (const ord of orders) {
    const refunded = refundMap.get(ord._id.toString()) || 0;
    const netGrandTotalPaise = Math.max(0, (ord.grandTotalPaise || 0) - refunded);
    const netCollectedPaise = Math.max(0, (ord.paidAmountPaise || 0) - refunded);
    if (netGrandTotalPaise <= 0) continue;

    validOrders.push({
      ...ord,
      refundedPaise: refunded,
      netGrandTotalPaise,
      netCollectedPaise,
    });
  }

  return validOrders;
}

async function computeSalesAnalytics(companyId, query = {}) {
  const window = resolveDateWindow(query);
  const tenantId = new mongoose.Types.ObjectId(companyId);

  const [currentOrders, prevOrders, firstOrderDates, products, categories, warehouses] =
    await Promise.all([
      fetchValidOrdersWithNetAmounts(companyId, window.start, window.end),
      fetchValidOrdersWithNetAmounts(companyId, window.prevStart, window.prevEnd),
      Order.aggregate([
        { $match: buildValidOrderMatch(companyId, null, window.end) },
        {
          $group: {
            _id: '$customerId',
            firstOrderDate: { $min: '$orderDate' },
          },
        },
      ]),
      Product.find({ companyId: tenantId })
        .select('_id name sku categoryId')
        .lean(),
      Category.find({ companyId: tenantId }).select('_id name').lean(),
      Warehouse.find({ companyId: tenantId }).select('_id name code').lean(),
    ]);

  const productMap = new Map(products.map((p) => [p._id.toString(), p]));
  const categoryMap = new Map(categories.map((c) => [c._id.toString(), c.name]));
  const warehouseMap = new Map(warehouses.map((w) => [w._id.toString(), w]));
  const firstOrderMap = new Map(
    firstOrderDates.map((row) => [row._id.toString(), new Date(row.firstOrderDate)])
  );

  const filterCategoryId = query.categoryId || null;
  const filterProductId = query.productId || null;

  let totalSalesPaise = 0;
  let totalRevenuePaise = 0;
  let orderCount = 0;

  const customerSeen = new Set();
  let newCustomers = 0;
  let returningCustomers = 0;

  const byCategoryMap = new Map();
  const byProductMap = new Map();
  const byWarehouseMap = new Map();
  const byDayMap = new Map();
  const byMonthMap = new Map();

  for (const order of currentOrders) {
    const matchingItems = [];
    let matchedLineTotal = 0;

    for (const item of order.items || []) {
      const prodId = item.productId.toString();
      const prod = productMap.get(prodId);
      const catId = prod?.categoryId ? prod.categoryId.toString() : 'uncategorized';

      if (filterProductId && prodId !== filterProductId) continue;
      if (filterCategoryId && catId !== filterCategoryId) continue;

      matchingItems.push({ item, prodId, catId });
      matchedLineTotal += item.lineTotalPaise || 0;
    }

    if ((filterProductId || filterCategoryId) && matchingItems.length === 0) {
      continue;
    }

    // Scale order revenue proportionally by matched line items when category/product filter is applied
    const orderGrossLines = (order.items || []).reduce(
      (s, i) => s + (i.lineTotalPaise || 0),
      0
    );
    const ratio =
      filterProductId || filterCategoryId
        ? orderGrossLines > 0
          ? matchedLineTotal / orderGrossLines
          : 0
        : 1;

    const effectiveSales = Math.round(order.netGrandTotalPaise * ratio);
    const effectiveRevenue = Math.round(order.netCollectedPaise * ratio);

    totalSalesPaise += effectiveSales;
    totalRevenuePaise += effectiveRevenue;
    orderCount += 1;

    const custId = order.customerId.toString();
    if (!customerSeen.has(custId)) {
      customerSeen.add(custId);
      const firstDate = firstOrderMap.get(custId);
      if (firstDate && firstDate >= window.start && firstDate <= window.end) {
        newCustomers += 1;
      } else {
        returningCustomers += 1;
      }
    }

    const whId = order.warehouseId.toString();
    const wh = warehouseMap.get(whId);
    const whEntry = byWarehouseMap.get(whId) || {
      warehouseId: whId,
      warehouseName: wh?.name || 'Unknown Warehouse',
      warehouseCode: wh?.code || '',
      ordersCount: 0,
      revenuePaise: 0,
    };
    whEntry.ordersCount += 1;
    whEntry.revenuePaise += effectiveSales;
    byWarehouseMap.set(whId, whEntry);

    const iso = new Date(order.orderDate).toISOString();
    const dayKey = iso.slice(0, 10);
    const monthKey = iso.slice(0, 7);

    const dayEntry = byDayMap.get(dayKey) || {
      date: dayKey,
      salesPaise: 0,
      revenuePaise: 0,
      orders: 0,
      units: 0,
    };
    dayEntry.salesPaise += effectiveSales;
    dayEntry.revenuePaise += effectiveRevenue;
    dayEntry.orders += 1;

    const monthEntry = byMonthMap.get(monthKey) || {
      month: monthKey,
      salesPaise: 0,
      revenuePaise: 0,
      orders: 0,
      units: 0,
    };
    monthEntry.salesPaise += effectiveSales;
    monthEntry.revenuePaise += effectiveRevenue;
    monthEntry.orders += 1;

    for (const { item, prodId, catId } of matchingItems) {
      const qty = item.quantity || 0;
      const netFactor =
        order.grandTotalPaise > 0
          ? order.netGrandTotalPaise / order.grandTotalPaise
          : 1;
      const lineSales = Math.round((item.lineTotalPaise || 0) * netFactor);

      dayEntry.units += qty;
      monthEntry.units += qty;

      const catEntry = byCategoryMap.get(catId) || {
        categoryId: catId,
        categoryName: categoryMap.get(catId) || 'Uncategorized',
        unitsSold: 0,
        revenuePaise: 0,
      };
      catEntry.unitsSold += qty;
      catEntry.revenuePaise += lineSales;
      byCategoryMap.set(catId, catEntry);

      const prodEntry = byProductMap.get(prodId) || {
        productId: prodId,
        sku: item.sku,
        productName: item.productName,
        categoryName: categoryMap.get(catId) || 'Uncategorized',
        unitsSold: 0,
        revenuePaise: 0,
      };
      prodEntry.unitsSold += qty;
      prodEntry.revenuePaise += lineSales;
      byProductMap.set(prodId, prodEntry);
    }

    byDayMap.set(dayKey, dayEntry);
    byMonthMap.set(monthKey, monthEntry);
  }

  let prevPeriodSalesPaise = 0;
  for (const prev of prevOrders) {
    if (!filterProductId && !filterCategoryId) {
      prevPeriodSalesPaise += prev.netGrandTotalPaise;
      continue;
    }
    const prevGrossLines = (prev.items || []).reduce(
      (s, i) => s + (i.lineTotalPaise || 0),
      0
    );
    let matched = 0;
    for (const item of prev.items || []) {
      const prodId = item.productId.toString();
      const catId = productMap.get(prodId)?.categoryId?.toString() || 'uncategorized';
      if (filterProductId && prodId !== filterProductId) continue;
      if (filterCategoryId && catId !== filterCategoryId) continue;
      matched += item.lineTotalPaise || 0;
    }
    if (matched > 0 && prevGrossLines > 0) {
      prevPeriodSalesPaise += Math.round(
        prev.netGrandTotalPaise * (matched / prevGrossLines)
      );
    }
  }

  const averageOrderValuePaise =
    orderCount > 0 ? Math.round(totalSalesPaise / orderCount) : 0;
  const revenueGrowthPercent =
    prevPeriodSalesPaise > 0
      ? Number(
          (((totalSalesPaise - prevPeriodSalesPaise) / prevPeriodSalesPaise) * 100).toFixed(2)
        )
      : null;

  return {
    filters: {
      range: window.range,
      from: window.start.toISOString(),
      to: window.end.toISOString(),
      previousFrom: window.prevStart.toISOString(),
      previousTo: window.prevEnd.toISOString(),
      categoryId: filterCategoryId,
      productId: filterProductId,
    },
    kpis: {
      totalSalesPaise,
      totalRevenuePaise,
      orderCount,
      averageOrderValuePaise,
      previousPeriodSalesPaise: prevPeriodSalesPaise,
      revenueGrowthPercent,
      returningCustomers,
      newCustomers,
    },
    salesByCategory: Array.from(byCategoryMap.values()).sort(
      (a, b) => b.revenuePaise - a.revenuePaise
    ),
    salesByProduct: Array.from(byProductMap.values()).sort(
      (a, b) => b.revenuePaise - a.revenuePaise
    ),
    salesByWarehouse: Array.from(byWarehouseMap.values()).sort(
      (a, b) => b.revenuePaise - a.revenuePaise
    ),
    salesByDay: Array.from(byDayMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    salesByMonth: Array.from(byMonthMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month)
    ),
  };
}

function computeCampaignKpis({
  impressions = 0,
  clicks = 0,
  conversions = 0,
  attributedRevenuePaise = 0,
  spendPaise = 0,
}) {
  const ctrPercent =
    impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : null;
  const conversionRatePercent =
    clicks > 0 ? Number(((conversions / clicks) * 100).toFixed(2)) : null;
  const cpcPaise = clicks > 0 ? Math.round(spendPaise / clicks) : null;
  const cpaPaise = conversions > 0 ? Math.round(spendPaise / conversions) : null;
  const roas =
    spendPaise > 0 ? Number((attributedRevenuePaise / spendPaise).toFixed(2)) : null;

  return {
    ctrPercent,
    conversionRatePercent,
    cpcPaise,
    cpaPaise,
    roas,
  };
}

async function aggregateCampaignPerformance(companyId, campaignIds = null, filters = {}) {
  const tenantId = new mongoose.Types.ObjectId(companyId);
  const campaignMatch = { companyId: tenantId };
  if (Array.isArray(campaignIds)) {
    campaignMatch._id = { $in: campaignIds.map((id) => new mongoose.Types.ObjectId(id)) };
  }
  if (filters.channel) {
    campaignMatch.channel = filters.channel;
  }

  const campaigns = await MarketingCampaign.find(campaignMatch)
    .sort({ startDate: -1 })
    .lean();

  if (campaigns.length === 0) {
    return [];
  }

  const ids = campaigns.map((c) => c._id);
  const [manualRows, utmRows] = await Promise.all([
    MarketingAttribution.aggregate([
      {
        $match: {
          companyId: tenantId,
          campaignId: { $in: ids },
          recordType: 'manual_metric',
        },
      },
      {
        $group: {
          _id: '$campaignId',
          impressions: { $sum: '$impressions' },
          clicks: { $sum: '$clicks' },
          websiteVisitors: { $sum: '$websiteVisitors' },
          leads: { $sum: '$leads' },
          manualOrders: { $sum: '$ordersCount' },
          manualRevenuePaise: { $sum: '$attributedRevenuePaise' },
          spendPaise: { $sum: '$spendPaise' },
          entryCount: { $sum: 1 },
        },
      },
    ]),
    MarketingAttribution.find({
      companyId: tenantId,
      campaignId: { $in: ids },
      recordType: 'utm_order',
      orderId: { $ne: null },
    })
      .select('campaignId orderId')
      .lean(),
  ]);

  const manualMap = new Map(manualRows.map((r) => [r._id.toString(), r]));
  const utmOrderIds = utmRows.map((u) => u.orderId).filter(Boolean);

  let validOrderMap = new Map();
  if (utmOrderIds.length > 0) {
    const [validOrders, refunds] = await Promise.all([
      Order.find({
        _id: { $in: utmOrderIds },
        companyId: tenantId,
        status: { $ne: 'cancelled' },
        paymentStatus: { $ne: 'refunded' },
        isTest: { $ne: true },
      })
        .select('_id grandTotalPaise')
        .lean(),
      Payment.aggregate([
        {
          $match: {
            companyId: tenantId,
            orderId: { $in: utmOrderIds },
            type: 'refund',
            status: 'completed',
          },
        },
        { $group: { _id: '$orderId', refundedPaise: { $sum: '$amountPaise' } } },
      ]),
    ]);
    const refundMap = new Map(refunds.map((r) => [r._id.toString(), r.refundedPaise]));
    validOrderMap = new Map(
      validOrders
        .map((o) => {
          const net = Math.max(
            0,
            (o.grandTotalPaise || 0) - (refundMap.get(o._id.toString()) || 0)
          );
          return [o._id.toString(), net];
        })
        .filter(([, net]) => net > 0)
    );
  }

  const utmByCampaign = new Map();
  for (const u of utmRows) {
    const net = validOrderMap.get(u.orderId.toString());
    if (!net) continue;
    const cKey = u.campaignId.toString();
    const prev = utmByCampaign.get(cKey) || { orders: 0, revenuePaise: 0 };
    prev.orders += 1;
    prev.revenuePaise += net;
    utmByCampaign.set(cKey, prev);
  }

  return campaigns.map((c) => {
    const key = c._id.toString();
    const manual = manualMap.get(key) || {
      impressions: 0,
      clicks: 0,
      websiteVisitors: 0,
      leads: 0,
      manualOrders: 0,
      manualRevenuePaise: 0,
      spendPaise: 0,
      entryCount: 0,
    };
    const utm = utmByCampaign.get(key) || { orders: 0, revenuePaise: 0 };

    const ordersCount = manual.manualOrders + utm.orders;
    const attributedRevenuePaise = manual.manualRevenuePaise + utm.revenuePaise;
    const kpis = computeCampaignKpis({
      impressions: manual.impressions,
      clicks: manual.clicks,
      conversions: ordersCount,
      attributedRevenuePaise,
      spendPaise: manual.spendPaise,
    });

    return {
      id: key,
      companyId: c.companyId.toString(),
      name: c.name,
      objective: c.objective,
      channel: c.channel,
      startDate: c.startDate,
      endDate: c.endDate,
      budgetPaise: c.budgetPaise,
      targetAudience: c.targetAudience || '',
      promotionDetails: c.promotionDetails || '',
      utmCampaign: c.utmCampaign,
      status: c.status,
      metrics: {
        impressions: manual.impressions,
        clicks: manual.clicks,
        websiteVisitors: manual.websiteVisitors,
        leads: manual.leads,
        ordersCount,
        manualOrders: manual.manualOrders,
        utmOrders: utm.orders,
        attributedRevenuePaise,
        manualRevenuePaise: manual.manualRevenuePaise,
        utmRevenuePaise: utm.revenuePaise,
        spendPaise: manual.spendPaise,
        manualEntryCount: manual.entryCount,
        ...kpis,
      },
      attributionAssumption: ATTRIBUTION_DISCLAIMER,
      createdAt: c.createdAt,
    };
  });
}

async function listCampaigns(companyId, query = {}) {
  const campaigns = await aggregateCampaignPerformance(companyId, null, query);

  const channelMap = new Map();
  let totalSpendPaise = 0;
  let totalAttributedRevenuePaise = 0;
  let totalImpressions = 0;
  let totalClicks = 0;
  let totalConversions = 0;

  for (const camp of campaigns) {
    const m = camp.metrics;
    totalSpendPaise += m.spendPaise;
    totalAttributedRevenuePaise += m.attributedRevenuePaise;
    totalImpressions += m.impressions;
    totalClicks += m.clicks;
    totalConversions += m.ordersCount;

    const ch = channelMap.get(camp.channel) || {
      channel: camp.channel,
      campaignCount: 0,
      impressions: 0,
      clicks: 0,
      ordersCount: 0,
      spendPaise: 0,
      attributedRevenuePaise: 0,
    };
    ch.campaignCount += 1;
    ch.impressions += m.impressions;
    ch.clicks += m.clicks;
    ch.ordersCount += m.ordersCount;
    ch.spendPaise += m.spendPaise;
    ch.attributedRevenuePaise += m.attributedRevenuePaise;
    channelMap.set(camp.channel, ch);
  }

  const channelPerformance = Array.from(channelMap.values()).map((ch) => ({
    ...ch,
    ...computeCampaignKpis({
      impressions: ch.impressions,
      clicks: ch.clicks,
      conversions: ch.ordersCount,
      attributedRevenuePaise: ch.attributedRevenuePaise,
      spendPaise: ch.spendPaise,
    }),
  }));

  return {
    campaigns,
    channelPerformance,
    summary: {
      campaignCount: campaigns.length,
      totalSpendPaise,
      totalAttributedRevenuePaise,
      totalImpressions,
      totalClicks,
      totalConversions,
      ...computeCampaignKpis({
        impressions: totalImpressions,
        clicks: totalClicks,
        conversions: totalConversions,
        attributedRevenuePaise: totalAttributedRevenuePaise,
        spendPaise: totalSpendPaise,
      }),
    },
    attributionDisclaimer: ATTRIBUTION_DISCLAIMER,
  };
}

async function createCampaign(companyId, actorId, payload, context = {}) {
  const existing = await MarketingCampaign.findOne({
    companyId,
    utmCampaign: payload.utmCampaign.trim().toLowerCase(),
  }).lean();
  if (existing) {
    throw new ApiError(
      409,
      `UTM campaign identifier '${payload.utmCampaign}' already exists in your company`
    );
  }

  const campaign = await MarketingCampaign.create({
    companyId,
    ...payload,
    utmCampaign: payload.utmCampaign.trim().toLowerCase(),
    createdBy: actorId,
  });

  await AuditLog.create({
    companyId,
    actorId,
    action: 'growth.campaign.create',
    resource: 'growth_intelligence',
    resourceId: campaign._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
    metadata: { name: campaign.name, utmCampaign: campaign.utmCampaign },
  });

  const [formatted] = await aggregateCampaignPerformance(companyId, [campaign._id]);
  return formatted;
}

async function updateCampaign(companyId, actorId, campaignId, payload, context = {}) {
  const campaign = await MarketingCampaign.findOne({ _id: campaignId, companyId });
  if (!campaign) {
    throw new ApiError(404, 'Marketing campaign not found in your company');
  }

  const nextStart = payload.startDate ? new Date(payload.startDate) : campaign.startDate;
  const nextEnd = payload.endDate ? new Date(payload.endDate) : campaign.endDate;
  if (nextEnd < nextStart) {
    throw new ApiError(400, 'endDate must be on or after startDate');
  }

  if (payload.utmCampaign) {
    const normalizedUtm = payload.utmCampaign.trim().toLowerCase();
    const conflict = await MarketingCampaign.findOne({
      companyId,
      utmCampaign: normalizedUtm,
      _id: { $ne: campaign._id },
    }).lean();
    if (conflict) {
      throw new ApiError(409, `UTM campaign '${normalizedUtm}' already exists`);
    }
    campaign.utmCampaign = normalizedUtm;
  }

  for (const field of [
    'name',
    'objective',
    'channel',
    'startDate',
    'endDate',
    'budgetPaise',
    'targetAudience',
    'promotionDetails',
    'status',
  ]) {
    if (payload[field] !== undefined) {
      campaign[field] = payload[field];
    }
  }

  await campaign.save();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'growth.campaign.update',
    resource: 'growth_intelligence',
    resourceId: campaign._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  const [formatted] = await aggregateCampaignPerformance(companyId, [campaign._id]);
  return formatted;
}

async function recordCampaignPerformance(
  companyId,
  actorId,
  campaignId,
  payload,
  context = {}
) {
  const campaign = await MarketingCampaign.findOne({ _id: campaignId, companyId }).lean();
  if (!campaign) {
    throw new ApiError(404, 'Marketing campaign not found in your company');
  }

  await MarketingAttribution.create({
    companyId,
    campaignId: campaign._id,
    recordType: 'manual_metric',
    periodStart: payload.periodStart || campaign.startDate,
    periodEnd: payload.periodEnd || campaign.endDate,
    impressions: payload.impressions || 0,
    clicks: payload.clicks || 0,
    websiteVisitors: payload.websiteVisitors || 0,
    leads: payload.leads || 0,
    ordersCount: payload.ordersCount || 0,
    attributedRevenuePaise: payload.attributedRevenuePaise || 0,
    spendPaise: payload.spendPaise || 0,
    utmCampaign: campaign.utmCampaign,
    attributionModel: 'manual_entry',
    notes: payload.notes || '',
    recordedBy: actorId,
  });

  await AuditLog.create({
    companyId,
    actorId,
    action: 'growth.campaign.record_performance',
    resource: 'growth_intelligence',
    resourceId: campaign._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return getCampaignPerformance(companyId, campaignId);
}

async function getCampaignPerformance(companyId, campaignId) {
  const [campaign] = await aggregateCampaignPerformance(companyId, [campaignId]);
  if (!campaign) {
    throw new ApiError(404, 'Marketing campaign not found in your company');
  }

  const [manualEntries, utmLinks] = await Promise.all([
    MarketingAttribution.find({
      companyId,
      campaignId,
      recordType: 'manual_metric',
    })
      .sort({ periodStart: -1, createdAt: -1 })
      .lean(),
    MarketingAttribution.find({
      companyId,
      campaignId,
      recordType: 'utm_order',
    })
      .populate({
        path: 'orderId',
        select: '_id orderNumber orderDate grandTotalPaise status paymentStatus isTest utmSource utmMedium',
      })
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const attributedOrders = utmLinks
    .map((u) => u.orderId)
    .filter(
      (o) =>
        o &&
        o.status !== 'cancelled' &&
        o.paymentStatus !== 'refunded' &&
        o.isTest !== true
    )
    .map((o) => ({
      orderId: o._id.toString(),
      orderNumber: o.orderNumber,
      orderDate: o.orderDate,
      grandTotalPaise: o.grandTotalPaise,
      paymentStatus: o.paymentStatus,
      utmSource: o.utmSource || '',
      utmMedium: o.utmMedium || '',
    }));

  return {
    campaign,
    manualEntries: manualEntries.map((e) => ({
      id: e._id.toString(),
      periodStart: e.periodStart,
      periodEnd: e.periodEnd,
      impressions: e.impressions,
      clicks: e.clicks,
      websiteVisitors: e.websiteVisitors,
      leads: e.leads,
      ordersCount: e.ordersCount,
      attributedRevenuePaise: e.attributedRevenuePaise,
      spendPaise: e.spendPaise,
      notes: e.notes || '',
      createdAt: e.createdAt,
    })),
    attributedOrders,
    attributionDisclaimer: ATTRIBUTION_DISCLAIMER,
  };
}

async function ensureCompanyEvents(companyId) {
  const count = await BusinessEvent.countDocuments({ companyId });
  if (count > 0) return;

  const year = new Date().getUTCFullYear();
  const docs = DEFAULT_FESTIVAL_TEMPLATES.map((tpl) => {
    const start = new Date(Date.UTC(year, tpl.monthStart - 1, tpl.dayStart));
    const endYear = tpl.monthEnd < tpl.monthStart ? year + 1 : year;
    const end = new Date(Date.UTC(endYear, tpl.monthEnd - 1, tpl.dayEnd, 23, 59, 59));
    return {
      companyId,
      name: tpl.name,
      eventType: tpl.eventType,
      seasonTag: tpl.seasonTag,
      startDate: start,
      endDate: end,
      isRecurringAnnual: true,
      expectedLiftPercent: 0,
      notes: 'Default retail calendar template (editable per company)',
      isActive: true,
    };
  });
  await BusinessEvent.insertMany(docs);
}

async function listBusinessEvents(companyId) {
  await ensureCompanyEvents(companyId);
  const events = await BusinessEvent.find({ companyId, isActive: true })
    .sort({ startDate: 1 })
    .lean();

  return events.map((ev) => ({
    id: ev._id.toString(),
    name: ev.name,
    eventType: ev.eventType,
    seasonTag: ev.seasonTag,
    startDate: ev.startDate,
    endDate: ev.endDate,
    isRecurringAnnual: Boolean(ev.isRecurringAnnual),
    expectedLiftPercent: ev.expectedLiftPercent || 0,
    notes: ev.notes || '',
    isActive: Boolean(ev.isActive),
  }));
}

async function createBusinessEvent(companyId, actorId, payload) {
  const ev = await BusinessEvent.create({
    companyId,
    ...payload,
    createdBy: actorId,
  });

  return {
    id: ev._id.toString(),
    name: ev.name,
    eventType: ev.eventType,
    seasonTag: ev.seasonTag,
    startDate: ev.startDate,
    endDate: ev.endDate,
    isRecurringAnnual: Boolean(ev.isRecurringAnnual),
    expectedLiftPercent: ev.expectedLiftPercent || 0,
    notes: ev.notes || '',
    isActive: Boolean(ev.isActive),
  };
}

async function updateBusinessEvent(companyId, eventId, payload) {
  const ev = await BusinessEvent.findOne({ _id: eventId, companyId });
  if (!ev) {
    throw new ApiError(404, 'Business calendar event not found in your company');
  }
  const nextStart = payload.startDate ? new Date(payload.startDate) : ev.startDate;
  const nextEnd = payload.endDate ? new Date(payload.endDate) : ev.endDate;
  if (nextEnd < nextStart) {
    throw new ApiError(400, 'endDate must be on or after startDate');
  }

  for (const field of [
    'name',
    'eventType',
    'seasonTag',
    'startDate',
    'endDate',
    'isRecurringAnnual',
    'expectedLiftPercent',
    'notes',
    'isActive',
  ]) {
    if (payload[field] !== undefined) {
      ev[field] = payload[field];
    }
  }
  await ev.save();

  return {
    id: ev._id.toString(),
    name: ev.name,
    eventType: ev.eventType,
    seasonTag: ev.seasonTag,
    startDate: ev.startDate,
    endDate: ev.endDate,
    isRecurringAnnual: Boolean(ev.isRecurringAnnual),
    expectedLiftPercent: ev.expectedLiftPercent || 0,
    notes: ev.notes || '',
    isActive: Boolean(ev.isActive),
  };
}

function deriveSeasonalBucketForDate(date) {
  const m = new Date(date).getUTCMonth() + 1; // 1..12
  if (m >= 3 && m <= 5) return 'summer';
  if (m >= 6 && m <= 9) return 'monsoon';
  return 'winter';
}

function eventWindowContainsDate(event, date) {
  const dt = new Date(date);
  const s = new Date(event.startDate);
  const e = new Date(event.endDate);
  if (!event.isRecurringAnnual) {
    return dt >= s && dt <= e;
  }
  const sm = s.getUTCMonth() * 100 + s.getUTCDate();
  const em = e.getUTCMonth() * 100 + e.getUTCDate();
  const dm = dt.getUTCMonth() * 100 + dt.getUTCDate();
  if (sm <= em) {
    return dm >= sm && dm <= em;
  }
  return dm >= sm || dm <= em;
}

async function computeSeasonalAnalysis(companyId) {
  const twoYearsAgo = new Date(Date.now() - 730 * 24 * 60 * 60 * 1000);
  const [orders, events, products, categories] = await Promise.all([
    fetchValidOrdersWithNetAmounts(companyId, twoYearsAgo, new Date()),
    listBusinessEvents(companyId),
    Product.find({ companyId }).select('_id name sku categoryId').lean(),
    Category.find({ companyId }).select('_id name').lean(),
  ]);

  const productMap = new Map(products.map((p) => [p._id.toString(), p]));
  const categoryMap = new Map(categories.map((c) => [c._id.toString(), c.name]));

  const seasonBuckets = new Map([
    ['summer', { season: 'summer', label: 'Summer (Mar–May)', revenuePaise: 0, orders: 0, daysSet: new Set() }],
    ['monsoon', { season: 'monsoon', label: 'Monsoon (Jun–Sep)', revenuePaise: 0, orders: 0, daysSet: new Set() }],
    ['winter', { season: 'winter', label: 'Winter (Oct–Feb)', revenuePaise: 0, orders: 0, daysSet: new Set() }],
  ]);

  const monthlyStats = new Map();
  const productSeasonCounts = new Map();
  const categorySeasonRevenue = new Map();

  for (const ord of orders) {
    const dt = new Date(ord.orderDate);
    const dayKey = dt.toISOString().slice(0, 10);
    const monthNum = dt.getUTCMonth() + 1;
    const seasonKey = deriveSeasonalBucketForDate(dt);

    const sb = seasonBuckets.get(seasonKey);
    sb.revenuePaise += ord.netGrandTotalPaise;
    sb.orders += 1;
    sb.daysSet.add(dayKey);

    const mEntry = monthlyStats.get(monthNum) || {
      monthNumber: monthNum,
      monthLabel: dt.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
      revenuePaise: 0,
      orders: 0,
      daysSet: new Set(),
    };
    mEntry.revenuePaise += ord.netGrandTotalPaise;
    mEntry.orders += 1;
    mEntry.daysSet.add(dayKey);
    monthlyStats.set(monthNum, mEntry);

    for (const item of ord.items || []) {
      const pId = item.productId.toString();
      const catId = productMap.get(pId)?.categoryId?.toString() || 'uncategorized';
      const catName = categoryMap.get(catId) || 'Uncategorized';

      const pSeason = productSeasonCounts.get(pId) || {
        productId: pId,
        sku: item.sku,
        productName: item.productName,
        categoryName: catName,
        bySeason: { summer: 0, monsoon: 0, winter: 0 },
        monthsActive: new Set(),
      };
      pSeason.bySeason[seasonKey] += item.quantity || 0;
      pSeason.monthsActive.add(monthNum);
      productSeasonCounts.set(pId, pSeason);

      const csKey = `${catName}::${seasonKey}`;
      const cs = categorySeasonRevenue.get(csKey) || {
        categoryName: catName,
        season: seasonKey,
        revenuePaise: 0,
        units: 0,
      };
      cs.revenuePaise += item.lineTotalPaise || 0;
      cs.units += item.quantity || 0;
      categorySeasonRevenue.set(csKey, cs);
    }
  }

  const eventPerformance = events.map((ev) => {
    let matchedOrders = 0;
    let matchedRevenuePaise = 0;
    for (const ord of orders) {
      if (eventWindowContainsDate(ev, ord.orderDate)) {
        matchedOrders += 1;
        matchedRevenuePaise += ord.netGrandTotalPaise;
      }
    }
    return {
      ...ev,
      historicalOrders: matchedOrders,
      historicalRevenuePaise: matchedRevenuePaise,
    };
  });

  const seasonalSummary = Array.from(seasonBuckets.values()).map((b) => ({
    season: b.season,
    label: b.label,
    revenuePaise: b.revenuePaise,
    orders: b.orders,
    activeDays: b.daysSet.size,
    avgDailyRevenuePaise: b.daysSet.size > 0 ? Math.round(b.revenuePaise / b.daysSet.size) : 0,
  }));

  const monthRanking = Array.from(monthlyStats.values())
    .map((m) => ({
      monthNumber: m.monthNumber,
      monthLabel: m.monthLabel,
      revenuePaise: m.revenuePaise,
      orders: m.orders,
      activeDays: m.daysSet.size,
    }))
    .sort((a, b) => b.revenuePaise - a.revenuePaise);

  const highSalesPeriods = monthRanking.slice(0, 3);
  const lowSalesPeriods = [...monthRanking].reverse().slice(0, 3);

  const seasonalProducts = [];
  const recurringDemandProducts = [];

  for (const p of productSeasonCounts.values()) {
    const entries = Object.entries(p.bySeason).sort((a, b) => b[1] - a[1]);
    const totalUnits = entries.reduce((s, [, qty]) => s + qty, 0);
    if (totalUnits <= 0) continue;

    const topShare = entries[0][1] / totalUnits;
    if (topShare >= 0.6 && totalUnits >= 3) {
      seasonalProducts.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        categoryName: p.categoryName,
        peakSeason: entries[0][0],
        peakSharePercent: Math.round(topShare * 100),
        totalUnits,
      });
    }
    if (p.monthsActive.size >= 2) {
      recurringDemandProducts.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        categoryName: p.categoryName,
        activeMonthsCount: p.monthsActive.size,
        totalUnits,
      });
    }
  }

  const now = new Date();
  const upcomingHorizon = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
  const upcomingOpportunities = eventPerformance.filter((ev) => {
    const s = new Date(ev.startDate);
    if (ev.isRecurringAnnual) {
      const candidate = new Date(Date.UTC(now.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()));
      if (candidate < now) candidate.setUTCFullYear(candidate.getUTCFullYear() + 1);
      return candidate >= now && candidate <= upcomingHorizon;
    }
    return s >= now && s <= upcomingHorizon;
  });

  return {
    dataSufficiencyWarning:
      orders.length < 15
        ? 'Limited multi-month sales history; seasonal classifications reflect currently recorded company orders and will strengthen as full-year history accumulates.'
        : null,
    totalHistoricalOrdersAnalyzed: orders.length,
    seasons: seasonalSummary,
    events: eventPerformance,
    highSalesPeriods,
    lowSalesPeriods,
    seasonalProducts,
    recurringDemandProducts: recurringDemandProducts.sort(
      (a, b) => b.totalUnits - a.totalUnits
    ),
    seasonalCategoryPerformance: Array.from(categorySeasonRevenue.values()).sort(
      (a, b) => b.revenuePaise - a.revenuePaise
    ),
    upcomingOpportunities,
  };
}

function buildSalesTrendsCsv(analytics) {
  const header = ['Date', 'Valid Sales (Paise)', 'Collected Revenue (Paise)', 'Orders', 'Units'];
  const rows = analytics.salesByDay.map((d) =>
    [
      escapeCsvCell(d.date),
      escapeCsvCell(d.salesPaise),
      escapeCsvCell(d.revenuePaise),
      escapeCsvCell(d.orders),
      escapeCsvCell(d.units),
    ].join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

function buildCampaignsCsv(campaignSummary) {
  const header = [
    'Campaign Name',
    'Channel',
    'UTM Campaign',
    'Status',
    'Budget (Paise)',
    'Spend (Paise)',
    'Impressions',
    'Clicks',
    'Orders',
    'Attributed Revenue (Paise)',
    'CTR (%)',
    'Conversion Rate (%)',
    'ROAS',
  ];
  const rows = campaignSummary.campaigns.map((c) => {
    const m = c.metrics;
    return [
      escapeCsvCell(c.name),
      escapeCsvCell(c.channel),
      escapeCsvCell(c.utmCampaign),
      escapeCsvCell(c.status),
      escapeCsvCell(c.budgetPaise),
      escapeCsvCell(m.spendPaise),
      escapeCsvCell(m.impressions),
      escapeCsvCell(m.clicks),
      escapeCsvCell(m.ordersCount),
      escapeCsvCell(m.attributedRevenuePaise),
      escapeCsvCell(m.ctrPercent ?? 'N/A'),
      escapeCsvCell(m.conversionRatePercent ?? 'N/A'),
      escapeCsvCell(m.roas ?? 'N/A'),
    ].join(',');
  });
  return [header.join(','), ...rows].join('\n');
}

module.exports = {
  ATTRIBUTION_DISCLAIMER,
  resolveDateWindow,
  fetchValidOrdersWithNetAmounts,
  computeSalesAnalytics,
  computeCampaignKpis,
  listCampaigns,
  createCampaign,
  updateCampaign,
  recordCampaignPerformance,
  getCampaignPerformance,
  listBusinessEvents,
  createBusinessEvent,
  updateBusinessEvent,
  computeSeasonalAnalysis,
  buildSalesTrendsCsv,
  buildCampaignsCsv,
};
