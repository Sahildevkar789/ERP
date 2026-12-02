const mongoose = require('mongoose');
const {
  Order,
  Product,
  Customer,
  Inventory,
  Purchase,
  StockMovement,
  Expense,
} = require('../../models');

const reportService = require('../reports/report.service');

const RANGE_DAYS = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

async function getDashboardOverview(companyId, range = '30d') {
  const tenantId = new mongoose.Types.ObjectId(companyId);
  const days = RANGE_DAYS[range] || 30;
  const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [
    revenueAgg,
    totalOrders,
    totalProducts,
    totalCustomers,
    lowStockItems,
    pendingPurchases,
    salesSeries,
    expenseSeries,
    topProductsAgg,
    inventoryStatsAgg,
    recentOrders,
    lowStockList,
    recentMovements,
  ] = await Promise.all([
    Order.aggregate([
      {
        $match: {
          companyId: tenantId,
          status: { $ne: 'cancelled' },
          paymentStatus: { $in: ['paid', 'partial'] },
        },
      },
      { $group: { _id: null, totalRevenuePaise: { $sum: '$grandTotalPaise' } } },
    ]),
    Order.countDocuments({
      companyId: tenantId,
      status: { $ne: 'cancelled' },
      paymentStatus: { $in: ['paid', 'partial'] },
    }),
    Product.countDocuments({ companyId: tenantId, status: 'active' }),
    Customer.countDocuments({ companyId: tenantId, status: 'active' }),
    Inventory.countDocuments({
      companyId: tenantId,
      status: 'active',
      $expr: { $lte: ['$quantityOnHand', '$reorderLevel'] },
    }),
    Purchase.countDocuments({
      companyId: tenantId,
      status: { $in: ['draft', 'ordered', 'partially_received'] },
    }),
    Order.aggregate([
      {
        $match: {
          companyId: tenantId,
          status: { $ne: 'cancelled' },
          orderDate: { $gte: startDate },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$orderDate' },
          },
          revenuePaise: { $sum: '$grandTotalPaise' },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Expense.aggregate([
      {
        $match: {
          companyId: tenantId,
          status: { $in: ['approved', 'paid'] },
          expenseDate: { $gte: startDate },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$expenseDate' },
          },
          expensePaise: { $sum: '$amountPaise' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Order.aggregate([
      {
        $match: {
          companyId: tenantId,
          status: { $ne: 'cancelled' },
          orderDate: { $gte: startDate },
        },
      },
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
      { $limit: 5 },
    ]),
    Inventory.aggregate([
      { $match: { companyId: tenantId, status: 'active' } },
      {
        $group: {
          _id: null,
          totalUnits: { $sum: '$quantityOnHand' },
          healthyCount: {
            $sum: {
              $cond: [{ $gt: ['$quantityOnHand', '$reorderLevel'] }, 1, 0],
            },
          },
          lowStockCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $gt: ['$quantityOnHand', 0] },
                    { $lte: ['$quantityOnHand', '$reorderLevel'] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          outOfStockCount: {
            $sum: { $cond: [{ $lte: ['$quantityOnHand', 0] }, 1, 0] },
          },
        },
      },
    ]),
    Order.find({ companyId: tenantId })
      .populate('customerId', 'name')
      .sort({ orderDate: -1 })
      .limit(5)
      .select('orderNumber channel grandTotalPaise paymentStatus status orderDate customerId')
      .lean(),
    Inventory.find({
      companyId: tenantId,
      status: 'active',
      $expr: { $lte: ['$quantityOnHand', '$reorderLevel'] },
    })
      .populate('productId', 'name sku')
      .populate('warehouseId', 'name code')
      .sort({ quantityOnHand: 1 })
      .limit(5)
      .lean(),
    StockMovement.find({ companyId: tenantId })
      .populate('productId', 'name sku')
      .populate('warehouseId', 'name code')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  const expenseByDate = new Map(
    expenseSeries.map((item) => [item._id, item.expensePaise])
  );
  const revenueByDate = new Map(
    salesSeries.map((item) => [item._id, item.revenuePaise])
  );
  const allDates = Array.from(
    new Set([...revenueByDate.keys(), ...expenseByDate.keys()])
  ).sort();

  const invSummary = inventoryStatsAgg[0] || {
    totalUnits: 0,
    healthyCount: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
  };

  return {
    range: RANGE_DAYS[range] ? range : '30d',
    kpis: {
      totalRevenuePaise: revenueAgg[0]?.totalRevenuePaise || 0,
      totalOrders,
      totalProducts,
      totalCustomers,
      lowStockItems,
      pendingPurchases,
    },
    charts: {
      salesOverview: salesSeries.map((s) => ({
        date: s._id,
        orders: s.orders,
        revenuePaise: s.revenuePaise,
      })),
      revenueTrends: allDates.map((date) => ({
        date,
        revenuePaise: revenueByDate.get(date) || 0,
        expensePaise: expenseByDate.get(date) || 0,
      })),
      topSellingProducts: topProductsAgg.map((p) => ({
        productId: p._id?.toString() || '',
        name: p.productName,
        sku: p.sku,
        unitsSold: p.unitsSold,
        revenuePaise: p.revenuePaise,
      })),
      inventoryOverview: {
        totalUnits: invSummary.totalUnits,
        breakdown: [
          { name: 'Healthy Stock', value: invSummary.healthyCount },
          { name: 'Low Stock', value: invSummary.lowStockCount },
          { name: 'Out of Stock', value: invSummary.outOfStockCount },
        ],
      },
    },
    tables: {
      recentOrders: recentOrders.map((o) => ({
        id: o._id.toString(),
        orderNumber: o.orderNumber,
        customerName: o.customerId?.name || 'Walk-in',
        channel: o.channel,
        grandTotalPaise: o.grandTotalPaise,
        paymentStatus: o.paymentStatus,
        status: o.status,
        orderDate: o.orderDate,
      })),
      lowStockProducts: lowStockList.map((item) => ({
        id: item._id.toString(),
        productName: item.productId?.name || 'Unknown Product',
        sku: item.productId?.sku || '—',
        warehouseName: item.warehouseId?.name || '—',
        quantityOnHand: item.quantityOnHand,
        reorderLevel: item.reorderLevel,
      })),
      recentStockMovements: recentMovements.map((m) => ({
        id: m._id.toString(),
        productName: m.productId?.name || 'Unknown Product',
        sku: m.productId?.sku || '—',
        warehouseName: m.warehouseId?.name || '—',
        type: m.type,
        quantityDelta: m.quantityDelta,
        balanceAfter: m.balanceAfter,
        createdAt: m.createdAt,
      })),
    },
  };
}

async function getDashboardSummary(companyId, query = {}) {
  const [profitReport, purchaseReport, expenseReport, overview] =
    await Promise.all([
      reportService.getProfitReport(companyId, query),
      reportService.getPurchasesReport(companyId, query),
      reportService.getExpensesReport(companyId, query),
      getDashboardOverview(companyId, query.range || '30d'),
    ]);

  const orderCount = profitReport.summary.validOrderCount;
  const totalRevenuePaise = profitReport.summary.grandTotalSalesPaise;

  return {
    totalRevenuePaise,
    orderCount,
    averageOrderValuePaise:
      orderCount > 0 ? Math.round(totalRevenuePaise / orderCount) : 0,
    purchaseTotalPaise: purchaseReport.summary.totalPurchasePaise || 0,
    expenseTotalPaise: expenseReport.summary.totalExpensePaise || 0,
    grossMarginEstimatePaise: profitReport.summary.grossProfitEstimatePaise,
    grossMarginPercent: profitReport.summary.grossMarginPercent,
    lowStockCount: overview.kpis.lowStockItems,
  };
}

module.exports = {
  getDashboardOverview,
  getDashboardSummary,
};
