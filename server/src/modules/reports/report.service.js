const mongoose = require('mongoose');
const {
  Company,
  Order,
  Product,
  Inventory,
  Purchase,
  Expense,
} = require('../../models');

const GRANULARITY_FORMATS = {
  daily: '%Y-%m-%d',
  weekly: '%Y-W%V',
  monthly: '%Y-%m',
  annual: '%Y',
};

function parseDateBounds(query = {}) {
  const endDate = query.endDate ? new Date(query.endDate) : new Date();
  if (!query.endDate) {
    endDate.setUTCHours(23, 59, 59, 999);
  }
  const startDate = query.startDate
    ? new Date(query.startDate)
    : new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);
  if (!query.startDate) {
    startDate.setUTCHours(0, 0, 0, 0);
  }
  return { startDate, endDate };
}

async function getCompanyTimezone(companyId) {
  const company = await Company.findById(companyId).select('timezone').lean();
  return company?.timezone || 'Asia/Kolkata';
}

function validSalesMatch(tenantId, startDate, endDate) {
  return {
    companyId: tenantId,
    status: { $ne: 'cancelled' },
    paymentStatus: { $in: ['paid', 'partial'] },
    orderDate: { $gte: startDate, $lte: endDate },
  };
}

async function getSalesReport(companyId, query = {}) {
  const tenantId = new mongoose.Types.ObjectId(companyId);
  const { startDate, endDate } = parseDateBounds(query);
  const timezone = await getCompanyTimezone(companyId);
  const granularity = GRANULARITY_FORMATS[query.granularity]
    ? query.granularity
    : 'daily';
  const dateFormat = GRANULARITY_FORMATS[granularity];

  const match = validSalesMatch(tenantId, startDate, endDate);

  const [summaryAgg, series, productPerformance, customerReport] =
    await Promise.all([
      Order.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            totalRevenuePaise: { $sum: '$grandTotalPaise' },
            totalDiscountsPaise: { $sum: '$discountTotalPaise' },
            totalTaxPaise: { $sum: '$taxTotalPaise' },
            totalPaidPaise: { $sum: '$paidAmountPaise' },
            orderCount: { $sum: 1 },
          },
        },
      ]),
      Order.aggregate([
        { $match: match },
        {
          $group: {
            _id: {
              $dateToString: {
                format: dateFormat,
                date: '$orderDate',
                timezone,
              },
            },
            revenuePaise: { $sum: '$grandTotalPaise' },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Order.aggregate([
        { $match: match },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.productId',
            productName: { $first: '$items.productName' },
            sku: { $first: '$items.sku' },
            unitsSold: { $sum: '$items.quantity' },
            revenuePaise: { $sum: '$items.lineTotalPaise' },
          },
        },
        { $sort: { revenuePaise: -1 } },
        { $limit: 20 },
      ]),
      Order.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$customerId',
            orderCount: { $sum: 1 },
            totalSpentPaise: { $sum: '$paidAmountPaise' },
            totalBilledPaise: { $sum: '$grandTotalPaise' },
          },
        },
        {
          $lookup: {
            from: 'customers',
            localField: '_id',
            foreignField: '_id',
            as: 'customer',
          },
        },
        { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
        { $sort: { totalBilledPaise: -1 } },
        { $limit: 20 },
      ]),
    ]);

  const s = summaryAgg[0] || {
    totalRevenuePaise: 0,
    totalDiscountsPaise: 0,
    totalTaxPaise: 0,
    totalPaidPaise: 0,
    orderCount: 0,
  };

  return {
    granularity,
    timezone,
    dateRange: { startDate, endDate },
    summary: {
      ...s,
      averageOrderValuePaise:
        s.orderCount > 0 ? Math.round(s.totalRevenuePaise / s.orderCount) : 0,
    },
    series: series.map((item) => ({
      period: item._id,
      revenuePaise: item.revenuePaise,
      orders: item.orders,
    })),
    productPerformance: productPerformance.map((p) => ({
      productId: p._id?.toString() || '',
      productName: p.productName,
      sku: p.sku,
      unitsSold: p.unitsSold,
      revenuePaise: p.revenuePaise,
    })),
    customerReport: customerReport.map((c) => ({
      customerId: c._id?.toString() || '',
      customerName: c.customer?.name || 'Walk-in Customer',
      customerCode: c.customer?.customerCode || '—',
      orderCount: c.orderCount,
      totalBilledPaise: c.totalBilledPaise,
      totalSpentPaise: c.totalSpentPaise,
    })),
  };
}

async function getInventoryReport(companyId) {
  const tenantId = new mongoose.Types.ObjectId(companyId);

  const rows = await Inventory.find({ companyId: tenantId, status: 'active' })
    .populate('productId', '_id name sku costPricePaise sellingPricePaise')
    .populate('warehouseId', '_id name code')
    .lean();

  let totalUnits = 0;
  let totalCostValuationPaise = 0;
  let totalRetailValuationPaise = 0;
  const warehouseMap = new Map();
  const lowStockItems = [];

  for (const r of rows) {
    const qty = r.quantityOnHand || 0;
    const costPaise = r.productId?.costPricePaise || 0;
    const sellPaise = r.productId?.sellingPricePaise || 0;
    const costVal = qty * costPaise;
    const retailVal = qty * sellPaise;

    totalUnits += qty;
    totalCostValuationPaise += costVal;
    totalRetailValuationPaise += retailVal;

    const whId = r.warehouseId?._id?.toString() || 'unknown';
    const currentWh = warehouseMap.get(whId) || {
      warehouseId: whId,
      warehouseName: r.warehouseId?.name || 'Unknown',
      warehouseCode: r.warehouseId?.code || '—',
      skuCount: 0,
      totalUnits: 0,
      costValuationPaise: 0,
    };
    currentWh.skuCount += 1;
    currentWh.totalUnits += qty;
    currentWh.costValuationPaise += costVal;
    warehouseMap.set(whId, currentWh);

    if (qty <= (r.reorderLevel ?? 10)) {
      lowStockItems.push({
        productId: r.productId?._id?.toString() || '',
        productName: r.productId?.name || 'Unknown',
        sku: r.productId?.sku || '—',
        warehouseName: r.warehouseId?.name || '—',
        quantityOnHand: qty,
        reorderLevel: r.reorderLevel ?? 10,
      });
    }
  }

  return {
    summary: {
      totalUnits,
      totalCostValuationPaise,
      totalRetailValuationPaise,
      lowStockCount: lowStockItems.length,
    },
    byWarehouse: Array.from(warehouseMap.values()),
    lowStockItems,
  };
}

async function getPurchasesReport(companyId, query = {}) {
  const tenantId = new mongoose.Types.ObjectId(companyId);
  const { startDate, endDate } = parseDateBounds(query);

  const match = {
    companyId: tenantId,
    status: { $ne: 'cancelled' },
    orderDate: { $gte: startDate, $lte: endDate },
  };

  const [summaryAgg, byStatus, supplierReport] = await Promise.all([
    Purchase.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalPurchasePaise: { $sum: '$grandTotalPaise' },
          poCount: { $sum: 1 },
        },
      },
    ]),
    Purchase.aggregate([
      {
        $match: {
          companyId: tenantId,
          orderDate: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalPaise: { $sum: '$grandTotalPaise' },
        },
      },
    ]),
    Purchase.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$supplierId',
          poCount: { $sum: 1 },
          totalSpendPaise: { $sum: '$grandTotalPaise' },
        },
      },
      {
        $lookup: {
          from: 'suppliers',
          localField: '_id',
          foreignField: '_id',
          as: 'supplier',
        },
      },
      { $unwind: { path: '$supplier', preserveNullAndEmptyArrays: true } },
      { $sort: { totalSpendPaise: -1 } },
    ]),
  ]);

  const summary = summaryAgg[0] || { totalPurchasePaise: 0, poCount: 0 };

  return {
    dateRange: { startDate, endDate },
    summary,
    byStatus: byStatus.map((s) => ({
      status: s._id,
      count: s.count,
      totalPaise: s.totalPaise,
    })),
    supplierReport: supplierReport.map((s) => ({
      supplierId: s._id?.toString() || '',
      supplierName: s.supplier?.name || 'Unknown Supplier',
      supplierCode: s.supplier?.code || '—',
      poCount: s.poCount,
      totalSpendPaise: s.totalSpendPaise,
    })),
  };
}

async function getExpensesReport(companyId, query = {}) {
  const tenantId = new mongoose.Types.ObjectId(companyId);
  const { startDate, endDate } = parseDateBounds(query);

  const match = {
    companyId: tenantId,
    status: { $in: ['approved', 'paid'] },
    expenseDate: { $gte: startDate, $lte: endDate },
  };

  const [summaryAgg, byCategory] = await Promise.all([
    Expense.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalExpensePaise: { $sum: '$amountPaise' },
          expenseCount: { $sum: 1 },
        },
      },
    ]),
    Expense.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$category',
          count: { $sum: 1 },
          totalPaise: { $sum: '$amountPaise' },
        },
      },
      { $sort: { totalPaise: -1 } },
    ]),
  ]);

  return {
    dateRange: { startDate, endDate },
    summary: summaryAgg[0] || { totalExpensePaise: 0, expenseCount: 0 },
    byCategory: byCategory.map((c) => ({
      category: c._id,
      count: c.count,
      totalPaise: c.totalPaise,
    })),
  };
}

async function getProfitReport(companyId, query = {}) {
  const tenantId = new mongoose.Types.ObjectId(companyId);
  const { startDate, endDate } = parseDateBounds(query);

  const salesMatch = validSalesMatch(tenantId, startDate, endDate);

  const [orders, expenseAgg] = await Promise.all([
    Order.find(salesMatch)
      .select('subtotalPaise discountTotalPaise taxTotalPaise grandTotalPaise items')
      .lean(),
    Expense.aggregate([
      {
        $match: {
          companyId: tenantId,
          status: { $in: ['approved', 'paid'] },
          expenseDate: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: null,
          operatingExpensesPaise: { $sum: '$amountPaise' },
        },
      },
    ]),
  ]);

  const productIds = Array.from(
    new Set(
      orders.flatMap((o) => o.items.map((i) => i.productId.toString()))
    )
  );
  const products = await Product.find({
    _id: { $in: productIds },
    companyId: tenantId,
  })
    .select('_id costPricePaise')
    .lean();
  const costMap = new Map(
    products.map((p) => [p._id.toString(), p.costPricePaise || 0])
  );

  let grossSalesPaise = 0;
  let discountsPaise = 0;
  let taxCollectedPaise = 0;
  let grandTotalSalesPaise = 0;
  let cogsPaise = 0;

  for (const order of orders) {
    grossSalesPaise += order.subtotalPaise || 0;
    discountsPaise += order.discountTotalPaise || 0;
    taxCollectedPaise += order.taxTotalPaise || 0;
    grandTotalSalesPaise += order.grandTotalPaise || 0;

    for (const item of order.items) {
      const unitCost = costMap.get(item.productId.toString()) || 0;
      cogsPaise += unitCost * (item.quantity || 0);
    }
  }

  const netSalesExTaxPaise = Math.max(0, grossSalesPaise - discountsPaise);
  const grossProfitEstimatePaise = netSalesExTaxPaise - cogsPaise;
  const operatingExpensesPaise =
    expenseAgg[0]?.operatingExpensesPaise || 0;
  const operatingProfitEstimatePaise =
    grossProfitEstimatePaise - operatingExpensesPaise;

  const grossMarginPercent =
    netSalesExTaxPaise > 0
      ? Number(((grossProfitEstimatePaise / netSalesExTaxPaise) * 100).toFixed(2))
      : 0;

  return {
    dateRange: { startDate, endDate },
    summary: {
      validOrderCount: orders.length,
      grossSalesPaise,
      discountsPaise,
      netSalesExTaxPaise,
      taxCollectedPaise,
      grandTotalSalesPaise,
      cogsPaise,
      grossProfitEstimatePaise,
      grossMarginPercent,
      operatingExpensesPaise,
      operatingProfitEstimatePaise,
    },
    methodology: {
      revenueBasis:
        'Calculated from non-cancelled orders with verified paid or partial payment status.',
      costBasis:
        'COGS estimated using current catalog costPricePaise multiplied by sold item quantities.',
      profitScope:
        'Operating profit estimate equals Net Sales (ex-tax, after discounts) minus COGS minus approved/paid operating expenses; excludes depreciation, interest, and income taxes.',
    },
  };
}

module.exports = {
  getSalesReport,
  getInventoryReport,
  getPurchasesReport,
  getExpensesReport,
  getProfitReport,
};
