const mongoose = require('mongoose');
const ApiError = require('../../utils/ApiError');
const {
  Order,
  Product,
  Inventory,
  Purchase,
  Supplier,
  Customer,
  Expense,
} = require('../../models');
const reportService = require('../reports/report.service');

function formatMoney(paise, currency = 'INR') {
  const major = (Number(paise || 0) / 100).toFixed(2);
  const symbol = currency === 'INR' ? '₹' : `${currency} `;
  return `${symbol}${Number(major).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function hasToolPermission(userPermissions, requiredPermissions = []) {
  if (!requiredPermissions.length) return true;
  if (!userPermissions) return false;
  return requiredPermissions.some((perm) =>
    typeof userPermissions.has === 'function'
      ? userPermissions.has(perm)
      : Array.isArray(userPermissions) && userPermissions.includes(perm)
  );
}

function resolveQuestionPeriod(question = '') {
  const q = String(question || '').toLowerCase();
  const now = new Date();

  if (q.includes('last month') || q.includes('previous month')) {
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0, 0)
    );
    const end = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999)
    );
    return {
      label: `${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)} (Last Calendar Month)`,
      startDate: start,
      endDate: end,
    };
  }

  if (q.includes('this month') || q.includes('current month')) {
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0)
    );
    return {
      label: `${start.toISOString().slice(0, 10)} to ${now.toISOString().slice(0, 10)} (Month to Date)`,
      startDate: start,
      endDate: now,
    };
  }

  if (q.includes('today')) {
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
    );
    return {
      label: `${start.toISOString().slice(0, 10)} (Today)`,
      startDate: start,
      endDate: now,
    };
  }

  if (q.includes('last 7 days') || q.includes('this week') || q.includes('past week')) {
    const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return {
      label: `${start.toISOString().slice(0, 10)} to ${now.toISOString().slice(0, 10)} (Last 7 Days)`,
      startDate: start,
      endDate: now,
    };
  }

  if (q.includes('90 days') || q.includes('quarter')) {
    const start = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    return {
      label: `${start.toISOString().slice(0, 10)} to ${now.toISOString().slice(0, 10)} (Last 90 Days)`,
      startDate: start,
      endDate: now,
    };
  }

  if (q.includes('12 months') || q.includes('this year') || q.includes('annual')) {
    const start = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
    return {
      label: `${start.toISOString().slice(0, 10)} to ${now.toISOString().slice(0, 10)} (Last 12 Months)`,
      startDate: start,
      endDate: now,
    };
  }

  const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  return {
    label: `${start.toISOString().slice(0, 10)} to ${now.toISOString().slice(0, 10)} (Last 30 Days)`,
    startDate: start,
    endDate: now,
  };
}

const TOOL_DEFINITIONS = {
  sales_summary: {
    requiredPermissions: ['reports:read', 'orders:read'],
    async execute({ companyId, currency, question }) {
      const period = resolveQuestionPeriod(question);
      const report = await reportService.getSalesReport(companyId, {
        startDate: period.startDate.toISOString(),
        endDate: period.endDate.toISOString(),
      });
      const summary = report.summary || {};
      const orderCount = summary.totalOrders || 0;
      const revPaise = summary.totalRevenuePaise || 0;
      const aovPaise = orderCount > 0 ? Math.round(revPaise / orderCount) : 0;

      return {
        tool_name: 'sales_summary',
        reporting_period: period.label,
        currency,
        summary: `Total verified sales revenue is ${formatMoney(revPaise, currency)} across ${orderCount} non-cancelled paid/partial order(s), with an average order value of ${formatMoney(aovPaise, currency)}.`,
        data: {
          metrics: {
            'Total Revenue': formatMoney(revPaise, currency),
            'Valid Orders': orderCount,
            'Average Order Value': formatMoney(aovPaise, currency),
            'Discounts Granted': formatMoney(summary.totalDiscountPaise || 0, currency),
            'Tax Collected': formatMoney(summary.totalTaxPaise || 0, currency),
          },
          items: (report.topProducts || []).slice(0, 5).map((p) => ({
            name: p.productName,
            detail: `${p.quantitySold} unit(s) sold · ${formatMoney(p.revenuePaise, currency)}`,
          })),
        },
        limitations: [
          'Includes only non-cancelled orders with paymentStatus of paid or partial.',
        ],
      };
    },
  },

  month_over_month_sales: {
    requiredPermissions: ['reports:read', 'orders:read'],
    async execute({ companyId, currency }) {
      const now = new Date();
      const thisStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0)
      );
      const lastStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0, 0)
      );
      const lastEnd = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999)
      );

      const [curr, prev] = await Promise.all([
        reportService.getSalesReport(companyId, {
          startDate: thisStart.toISOString(),
          endDate: now.toISOString(),
        }),
        reportService.getSalesReport(companyId, {
          startDate: lastStart.toISOString(),
          endDate: lastEnd.toISOString(),
        }),
      ]);

      const currRev = curr.summary?.totalRevenuePaise || 0;
      const prevRev = prev.summary?.totalRevenuePaise || 0;
      const currOrders = curr.summary?.totalOrders || 0;
      const prevOrders = prev.summary?.totalOrders || 0;
      const deltaPct =
        prevRev > 0
          ? Number((((currRev - prevRev) / prevRev) * 100).toFixed(2))
          : null;

      const deltaText =
        deltaPct === null
          ? 'Previous month had zero recorded sales revenue, so percentage growth is not defined.'
          : `${deltaPct >= 0 ? '+' : ''}${deltaPct}% compared to last month.`;

      return {
        tool_name: 'month_over_month_sales',
        reporting_period: `${lastStart.toISOString().slice(0, 10)} vs ${thisStart.toISOString().slice(0, 10)} to ${now.toISOString().slice(0, 10)}`,
        currency,
        summary: `This month-to-date revenue is ${formatMoney(currRev, currency)} (${currOrders} orders) vs ${formatMoney(prevRev, currency)} (${prevOrders} orders) last calendar month. ${deltaText}`,
        data: {
          metrics: {
            'This Month Revenue (MTD)': formatMoney(currRev, currency),
            'This Month Orders': currOrders,
            'Last Month Revenue': formatMoney(prevRev, currency),
            'Last Month Orders': prevOrders,
            'Revenue Change': deltaPct === null ? 'N/A (0 baseline)' : `${deltaPct}%`,
          },
        },
        limitations: [
          'Compares month-to-date calendar revenue against the complete previous calendar month.',
        ],
      };
    },
  },

  top_selling_products: {
    requiredPermissions: ['reports:read', 'orders:read'],
    async execute({ companyId, currency, question }) {
      const period = resolveQuestionPeriod(question);
      const report = await reportService.getSalesReport(companyId, {
        startDate: period.startDate.toISOString(),
        endDate: period.endDate.toISOString(),
      });
      const products = (report.topProducts || []).slice(0, 5);
      const days = Math.max(
        1,
        Math.ceil((period.endDate - period.startDate) / (24 * 60 * 60 * 1000))
      );

      return {
        tool_name: 'top_selling_products',
        reporting_period: period.label,
        currency,
        summary:
          products.length > 0
            ? `Top selling product is ${products[0].productName} (${products[0].sku}) with ${products[0].quantitySold} unit(s) sold (${(products[0].quantitySold / days).toFixed(2)} units/day) generating ${formatMoney(products[0].revenuePaise, currency)}.`
            : 'No product sales recorded during this reporting window.',
        data: {
          items: products.map((p, idx) => ({
            name: `#${idx + 1} ${p.productName} (${p.sku})`,
            detail: `${p.quantitySold} units (${(p.quantitySold / days).toFixed(2)}/day) · Revenue ${formatMoney(p.revenuePaise, currency)}`,
          })),
        },
        limitations: ['Ranked by paid/partial non-cancelled order quantities.'],
      };
    },
  },

  top_categories: {
    requiredPermissions: ['reports:read', 'orders:read'],
    async execute({ companyId, currency, question }) {
      const period = resolveQuestionPeriod(question);
      const tenantId = new mongoose.Types.ObjectId(companyId);

      const categoryAgg = await Order.aggregate([
        {
          $match: {
            companyId: tenantId,
            status: { $ne: 'cancelled' },
            paymentStatus: { $in: ['paid', 'partial'] },
            orderDate: { $gte: period.startDate, $lte: period.endDate },
          },
        },
        { $unwind: '$items' },
        {
          $lookup: {
            from: 'products',
            localField: 'items.productId',
            foreignField: '_id',
            as: 'product',
          },
        },
        { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: 'categories',
            localField: 'product.categoryId',
            foreignField: '_id',
            as: 'category',
          },
        },
        { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: { $ifNull: ['$category.name', 'Uncategorized'] },
            revenuePaise: { $sum: '$items.lineTotalPaise' },
            unitsSold: { $sum: '$items.quantity' },
          },
        },
        { $sort: { revenuePaise: -1 } },
        { $limit: 5 },
      ]);

      return {
        tool_name: 'top_categories',
        reporting_period: period.label,
        currency,
        summary:
          categoryAgg.length > 0
            ? `Highest revenue category is ${categoryAgg[0]._id} with ${formatMoney(categoryAgg[0].revenuePaise, currency)} across ${categoryAgg[0].unitsSold} unit(s).`
            : 'No category revenue recorded in this reporting window.',
        data: {
          items: categoryAgg.map((c, idx) => ({
            name: `#${idx + 1} ${c._id}`,
            detail: `${formatMoney(c.revenuePaise, currency)} revenue · ${c.unitsSold} units`,
          })),
        },
        limitations: ['Only active non-cancelled paid/partial orders are included.'],
      };
    },
  },

  low_stock_alerts: {
    requiredPermissions: ['inventory:read'],
    async execute({ companyId, currency }) {
      const report = await reportService.getInventoryReport(companyId);
      const lowItems = report.lowStockItems || [];
      const sorted = [...lowItems].sort(
        (a, b) => a.quantityOnHand - b.quantityOnHand
      );

      return {
        tool_name: 'low_stock_alerts',
        reporting_period: 'Current Real-Time Inventory Snapshot',
        currency,
        summary:
          sorted.length > 0
            ? `${sorted.length} inventory item(s) are at or below their reorder level and need restocking review.`
            : 'All active warehouse SKUs are currently above their configured reorder thresholds.',
        data: {
          metrics: {
            'Low-Stock SKUs': sorted.length,
            'Total Units on Hand': report.summary?.totalUnits || 0,
          },
          items: sorted.slice(0, 8).map((item) => ({
            name: `${item.productName} (${item.sku})`,
            detail: `On hand: ${item.quantityOnHand} | Reorder level: ${item.reorderLevel} | Warehouse: ${item.warehouseName}`,
          })),
          suggestions:
            sorted.length > 0
              ? [
                  `Prioritize creating purchase orders for ${sorted
                    .slice(0, 3)
                    .map((i) => i.productName)
                    .join(', ')}.`,
                ]
              : [],
        },
        limitations: ['Snapshot reflects live warehouse Inventory records at query time.'],
      };
    },
  },

  inventory_summary: {
    requiredPermissions: ['inventory:read'],
    async execute({ companyId, currency }) {
      const report = await reportService.getInventoryReport(companyId);
      const sum = report.summary || {};

      return {
        tool_name: 'inventory_summary',
        reporting_period: 'Current Real-Time Inventory Snapshot',
        currency,
        summary: `Total inventory on hand is ${sum.totalUnits || 0} unit(s) with cost valuation ${formatMoney(sum.totalCostValuationPaise || 0, currency)} and retail valuation ${formatMoney(sum.totalRetailValuationPaise || 0, currency)}.`,
        data: {
          metrics: {
            'Total Units': sum.totalUnits || 0,
            'Cost Valuation': formatMoney(sum.totalCostValuationPaise || 0, currency),
            'Retail Valuation': formatMoney(sum.totalRetailValuationPaise || 0, currency),
            'Low-Stock Count': sum.lowStockCount || 0,
          },
          items: (report.byWarehouse || []).slice(0, 5).map((wh) => ({
            name: `${wh.warehouseName} (${wh.warehouseCode})`,
            detail: `${wh.skuCount} SKUs · ${wh.totalUnits} units · ${formatMoney(wh.costValuationPaise, currency)}`,
          })),
        },
        limitations: ['Valuations are computed from active Inventory rows x catalog prices.'],
      };
    },
  },

  purchase_summary: {
    requiredPermissions: ['purchases:read'],
    async execute({ companyId, currency, question }) {
      const period = resolveQuestionPeriod(question);
      const report = await reportService.getPurchasesReport(companyId, {
        startDate: period.startDate.toISOString(),
        endDate: period.endDate.toISOString(),
      });
      const sum = report.summary || {};

      return {
        tool_name: 'purchase_summary',
        reporting_period: period.label,
        currency,
        summary: `Recorded ${sum.poCount || 0} non-cancelled purchase order(s) totaling ${formatMoney(sum.totalPurchasePaise || 0, currency)}.`,
        data: {
          metrics: {
            'Purchase Orders': sum.poCount || 0,
            'Total Purchase Value': formatMoney(sum.totalPurchasePaise || 0, currency),
          },
          items: (report.supplierReport || []).slice(0, 5).map((s) => ({
            name: `${s.supplierName} (${s.supplierCode})`,
            detail: `${s.poCount} POs · ${formatMoney(s.totalSpendPaise, currency)}`,
          })),
        },
        limitations: ['Excludes cancelled purchase orders.'],
      };
    },
  },

  supplier_summary: {
    requiredPermissions: ['suppliers:read'],
    async execute({ companyId, currency }) {
      const tenantId = new mongoose.Types.ObjectId(companyId);
      const [activeCount, topSuppliers] = await Promise.all([
        Supplier.countDocuments({ companyId: tenantId, status: 'active' }),
        Purchase.aggregate([
          { $match: { companyId: tenantId, status: { $ne: 'cancelled' } } },
          {
            $group: {
              _id: '$supplierId',
              poCount: { $sum: 1 },
              spendPaise: { $sum: '$grandTotalPaise' },
            },
          },
          { $sort: { spendPaise: -1 } },
          { $limit: 5 },
          {
            $lookup: {
              from: 'suppliers',
              localField: '_id',
              foreignField: '_id',
              as: 'supplier',
            },
          },
          { $unwind: { path: '$supplier', preserveNullAndEmptyArrays: true } },
        ]),
      ]);

      return {
        tool_name: 'supplier_summary',
        reporting_period: 'All-Time Active Suppliers',
        currency,
        summary: `Company has ${activeCount} active supplier(s).`,
        data: {
          metrics: { 'Active Suppliers': activeCount },
          items: topSuppliers.map((row) => ({
            name: row.supplier?.name || 'Supplier',
            detail: `${row.poCount} POs · ${formatMoney(row.spendPaise, currency)}`,
          })),
        },
        limitations: ['Supplier contact details (email/phone) are omitted for privacy.'],
      };
    },
  },

  customer_summary: {
    requiredPermissions: ['customers:read'],
    async execute({ companyId, currency }) {
      const tenantId = new mongoose.Types.ObjectId(companyId);
      const [totalCustomers, recentOrders] = await Promise.all([
        Customer.countDocuments({ companyId: tenantId, status: { $ne: 'inactive' } }),
        Order.aggregate([
          {
            $match: {
              companyId: tenantId,
              status: { $ne: 'cancelled' },
              paymentStatus: { $in: ['paid', 'partial'] },
            },
          },
          {
            $group: {
              _id: '$customerId',
              orderCount: { $sum: 1 },
              spendPaise: { $sum: '$grandTotalPaise' },
            },
          },
        ]),
      ]);

      const repeatBuyers = recentOrders.filter((c) => c.orderCount > 1).length;
      const singleBuyers = recentOrders.filter((c) => c.orderCount === 1).length;

      return {
        tool_name: 'customer_summary',
        reporting_period: 'All-Time Customer Ledger',
        currency,
        summary: `Company has ${totalCustomers} active customer record(s), with ${repeatBuyers} repeat buyer(s) and ${singleBuyers} single-order buyer(s).`,
        data: {
          metrics: {
            'Active Customers': totalCustomers,
            'Repeat Buyers': repeatBuyers,
            'Single-Order Buyers': singleBuyers,
          },
        },
        limitations: ['Customer PII (emails, phone numbers, addresses) is intentionally redacted.'],
      };
    },
  },

  expense_summary: {
    requiredPermissions: ['expenses:read', 'reports:read'],
    async execute({ companyId, currency, question }) {
      const period = resolveQuestionPeriod(question);
      const report = await reportService.getExpensesReport(companyId, {
        startDate: period.startDate.toISOString(),
        endDate: period.endDate.toISOString(),
      });
      const sum = report.summary || {};

      return {
        tool_name: 'expense_summary',
        reporting_period: period.label,
        currency,
        summary: `Approved/paid operating expenses total ${formatMoney(sum.totalExpensePaise || 0, currency)} across ${sum.expenseCount || 0} record(s).`,
        data: {
          metrics: {
            'Total Expenses': formatMoney(sum.totalExpensePaise || 0, currency),
            'Expense Count': sum.expenseCount || 0,
          },
          items: (report.byCategory || []).slice(0, 5).map((cat) => ({
            name: String(cat.category || 'general'),
            detail: `${cat.count} entries · ${formatMoney(cat.totalPaise, currency)}`,
          })),
        },
        limitations: ['Includes only approved or paid expense records.'],
      };
    },
  },

  profit_summary: {
    requiredPermissions: ['reports:read'],
    async execute({ companyId, currency, question }) {
      const period = resolveQuestionPeriod(question);
      const report = await reportService.getProfitReport(companyId, {
        startDate: period.startDate.toISOString(),
        endDate: period.endDate.toISOString(),
      });
      const s = report.summary || {};

      return {
        tool_name: 'profit_summary',
        reporting_period: period.label,
        currency,
        summary: `Estimated gross profit is ${formatMoney(s.grossProfitEstimatePaise || 0, currency)} (${s.grossMarginPercent || 0}% margin) and estimated operating profit is ${formatMoney(s.operatingProfitEstimatePaise || 0, currency)}.`,
        data: {
          metrics: {
            'Net Sales (ex-tax)': formatMoney(s.netSalesExTaxPaise || 0, currency),
            'Estimated COGS': formatMoney(s.cogsPaise || 0, currency),
            'Gross Profit Est.': formatMoney(s.grossProfitEstimatePaise || 0, currency),
            'Operating Expenses': formatMoney(s.operatingExpensesPaise || 0, currency),
            'Operating Profit Est.': formatMoney(s.operatingProfitEstimatePaise || 0, currency),
          },
        },
        limitations: [
          report.methodology?.profitScope ||
            'COGS uses current catalog costPricePaise.',
        ],
      };
    },
  },

  sales_decline_diagnosis: {
    requiredPermissions: ['reports:read', 'inventory:read'],
    async execute({ companyId, currency }) {
      const now = new Date();
      const recentStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const priorStart = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

      const [recentSales, priorSales, inventoryReport] = await Promise.all([
        reportService.getSalesReport(companyId, {
          startDate: recentStart.toISOString(),
          endDate: now.toISOString(),
        }),
        reportService.getSalesReport(companyId, {
          startDate: priorStart.toISOString(),
          endDate: recentStart.toISOString(),
        }),
        reportService.getInventoryReport(companyId),
      ]);

      const rRev = recentSales.summary?.totalRevenuePaise || 0;
      const pRev = priorSales.summary?.totalRevenuePaise || 0;
      const rOrders = recentSales.summary?.totalOrders || 0;
      const pOrders = priorSales.summary?.totalOrders || 0;
      const lowStockCount = inventoryReport.summary?.lowStockCount || 0;
      const diffPaise = rRev - pRev;
      const diffPct =
        pRev > 0 ? Number(((diffPaise / pRev) * 100).toFixed(2)) : null;

      let summaryText = `Last 30 days revenue is ${formatMoney(rRev, currency)} (${rOrders} orders) vs ${formatMoney(pRev, currency)} (${pOrders} orders) in the prior 30-day period.`;
      if (diffPct !== null && diffPct < 0) {
        summaryText += ` Revenue declined by ${Math.abs(diffPct)}% (${formatMoney(Math.abs(diffPaise), currency)}).`;
      } else if (diffPct !== null) {
        summaryText += ` Revenue did not decline; it changed by +${diffPct}%.`;
      }

      const suggestions = [];
      if (lowStockCount > 0) {
        suggestions.push(
          `${lowStockCount} SKU(s) are currently at or below reorder level, which may limit fulfillment.`
        );
      }
      if (rOrders < pOrders) {
        suggestions.push(
          'Order volume dropped compared to the previous 30-day window; review customer retention or targeted campaigns.'
        );
      }

      return {
        tool_name: 'sales_decline_diagnosis',
        reporting_period: 'Last 30 Days vs Prior 30 Days',
        currency,
        summary: summaryText,
        data: {
          metrics: {
            'Last 30d Revenue': formatMoney(rRev, currency),
            'Prior 30d Revenue': formatMoney(pRev, currency),
            'Last 30d Orders': rOrders,
            'Prior 30d Orders': pOrders,
            'Current Low-Stock SKUs': lowStockCount,
          },
          suggestions,
        },
        limitations: [
          'Correlates internal sales order volume and live stockouts; external market demand or foot-traffic data is outside ERP scope.',
        ],
      };
    },
  },
};

function selectToolsFromQuestion(question = '') {
  const q = String(question || '').toLowerCase().trim();

  // Check genuinely ambiguous single-word or vague requests
  const trimmedWords = q.split(/\s+/).filter(Boolean);
  if (
    trimmedWords.length <= 2 &&
    ['compare', 'report', 'stats', 'summary', 'help', 'analytics'].includes(q)
  ) {
    return {
      tools: [],
      needsClarification: true,
      clarificationPrompt:
        'Could you clarify which business area and time range you want (for example: revenue last month, low-stock items, top-selling products, or expenses this month)?',
    };
  }

  const matched = new Set();

  if (
    /drop|decline|decrease|fell|why\s+did\s+sales|downward/.test(q) &&
    /sale|revenue|order/.test(q)
  ) {
    matched.add('sales_decline_diagnosis');
  }

  if (
    /(compare|vs|versus|month[\s-]+over[\s-]+month|mom|previous month)/.test(q) &&
    /(sale|revenue|month|order|growth)/.test(q)
  ) {
    matched.add('month_over_month_sales');
  }

  if (/fastest[\s-]+selling|top[\s-]+selling|best[\s-]+selling|top products/.test(q)) {
    matched.add('top_selling_products');
  }

  if (/top category|best category|highest.*categor|category.*revenue/.test(q)) {
    matched.add('top_categories');
  }

  if (/low[\s-]+stock|reorder|out of stock|running low|restock/.test(q)) {
    matched.add('low_stock_alerts');
  }

  if (/inventory|warehouse|stock value|valuation|units on hand/.test(q)) {
    matched.add('inventory_summary');
  }

  if (/purchase|po\b|procurement|goods receipt/.test(q)) {
    matched.add('purchase_summary');
  }

  if (/supplier|vendor/.test(q)) {
    matched.add('supplier_summary');
  }

  if (/customer|buyer|repeat buyer|client/.test(q)) {
    matched.add('customer_summary');
  }

  if (/expense|spending|operating cost/.test(q)) {
    matched.add('expense_summary');
  }

  if (/profit|margin|cogs/.test(q)) {
    matched.add('profit_summary');
  }

  if (
    /revenue|sales|orders?\b/.test(q) &&
    !matched.has('month_over_month_sales') &&
    !matched.has('sales_decline_diagnosis') &&
    !matched.has('top_categories')
  ) {
    matched.add('sales_summary');
  }

  return {
    tools: Array.from(matched),
    needsClarification: false,
    clarificationPrompt: null,
  };
}

async function runAuthorizedTools({
  companyId,
  currency,
  question,
  userPermissions,
  requestedTools,
}) {
  if (Array.isArray(requestedTools) && requestedTools.length > 0) {
    const unknown = requestedTools.filter(
      (name) => !Object.prototype.hasOwnProperty.call(TOOL_DEFINITIONS, name)
    );
    if (unknown.length > 0) {
      throw new ApiError(
        400,
        `Unsupported assistant tool requested: ${unknown.join(', ')}`
      );
    }

    const forbidden = requestedTools.filter((name) => {
      const def = TOOL_DEFINITIONS[name];
      return !hasToolPermission(userPermissions, def.requiredPermissions);
    });
    if (forbidden.length > 0) {
      throw new ApiError(
        403,
        `You lack required ERP permissions to execute tool(s): ${forbidden.join(', ')}`
      );
    }

    const toolResults = await Promise.all(
      requestedTools.map((name) =>
        TOOL_DEFINITIONS[name].execute({ companyId, currency, question })
      )
    );
    return {
      toolResults,
      blockedTools: [],
      needsClarification: false,
      clarificationPrompt: null,
    };
  }

  const selection = selectToolsFromQuestion(question);
  if (selection.needsClarification) {
    return {
      toolResults: [],
      blockedTools: [],
      needsClarification: true,
      clarificationPrompt: selection.clarificationPrompt,
    };
  }

  const allowed = [];
  const blockedTools = [];

  for (const name of selection.tools) {
    const def = TOOL_DEFINITIONS[name];
    if (hasToolPermission(userPermissions, def.requiredPermissions)) {
      allowed.push(name);
    } else {
      blockedTools.push(name);
    }
  }

  const toolResults = await Promise.all(
    allowed.map((name) =>
      TOOL_DEFINITIONS[name].execute({ companyId, currency, question })
    )
  );

  return {
    toolResults,
    blockedTools,
    needsClarification: false,
    clarificationPrompt: null,
  };
}

module.exports = {
  ALLOWED_TOOLS: Object.keys(TOOL_DEFINITIONS),
  resolveQuestionPeriod,
  selectToolsFromQuestion,
  runAuthorizedTools,
};
