const mongoose = require('mongoose');
const ApiError = require('../../utils/ApiError');
const { generateRandomToken } = require('../../utils/crypto');
const { parseCsvRows, toCsv } = require('../../utils/csv');
const {
  Company,
  Warehouse,
  Category,
  Product,
  Customer,
  Order,
  Invoice,
  Payment,
  AuditLog,
} = require('../../models');

const VALID_CHANNELS = new Set(['pos', 'direct', 'ecommerce', 'wholesale']);
const VALID_METHODS = new Set([
  'cash',
  'card',
  'upi',
  'bank_transfer',
  'cheque',
  'gateway',
  'other',
]);

function normalizeRowKeys(row = {}) {
  const map = {};
  for (const [key, val] of Object.entries(row)) {
    const norm = String(key || '')
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, '');
    map[norm] = typeof val === 'string' ? val.trim() : val;
  }
  return map;
}

function getField(normMap, candidates) {
  for (const k of candidates) {
    if (normMap[k] !== undefined && normMap[k] !== '') {
      return normMap[k];
    }
  }
  return '';
}

function slugifyCategory(name) {
  return (
    String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'imported-catalog'
  );
}

function getPastSalesCsvTemplate() {
  const headers = [
    'orderDate',
    'orderNumber',
    'sku',
    'productName',
    'category',
    'quantity',
    'unitPrice',
    'taxRatePercent',
    'channel',
    'paymentMethod',
    'customerName',
  ];
  const sampleRows = [
    {
      orderDate: '2024-04-12',
      orderNumber: 'HIST-2024-0001',
      sku: 'SPRT-CRK-001',
      productName: 'SS Ton English Willow Cricket Bat',
      category: 'Cricket Equipment',
      quantity: 2,
      unitPrice: 6800,
      taxRatePercent: 12,
      channel: 'pos',
      paymentMethod: 'upi',
      customerName: 'Rohan Sharma',
    },
    {
      orderDate: '2024-10-28',
      orderNumber: 'HIST-2024-0002',
      sku: 'SPRT-RUN-001',
      productName: 'Puma Velocity Nitro Running Shoes',
      category: 'Running & Footwear',
      quantity: 1,
      unitPrice: 7999,
      taxRatePercent: 12,
      channel: 'ecommerce',
      paymentMethod: 'card',
      customerName: 'Ananya Deshmukh',
    },
  ];
  return toCsv(headers, sampleRows);
}

async function importHistoricalSalesCsv(
  companyId,
  actorId,
  csvBuffer,
  context = {}
) {
  if (!csvBuffer || !csvBuffer.length) {
    throw new ApiError(400, 'CSV file is required');
  }

  const parsedRows = parseCsvRows(csvBuffer.toString('utf8'));
  if (!parsedRows.length) {
    throw new ApiError(400, 'CSV file contains no data rows');
  }
  if (parsedRows.length > 2500) {
    throw new ApiError(400, 'Maximum 2,500 CSV rows allowed per upload');
  }

  const [company, existingWarehouses, categories, products, customers] =
    await Promise.all([
      Company.findById(companyId).lean(),
      Warehouse.find({ companyId, status: 'active' }).sort({ isDefault: -1 }).lean(),
      Category.find({ companyId }).lean(),
      Product.find({ companyId }).lean(),
      Customer.find({ companyId }).lean(),
    ]);

  if (!company) {
    throw new ApiError(404, 'Company not found');
  }

  let defaultWarehouse = existingWarehouses[0];
  if (!defaultWarehouse) {
    defaultWarehouse = await Warehouse.create({
      companyId,
      name: 'Main Store Warehouse',
      code: 'WH-MAIN',
      isDefault: true,
    });
  }

  const categoryByName = new Map(
    categories.map((c) => [c.name.toLowerCase(), c])
  );
  const categoryBySlug = new Map(
    categories.map((c) => [c.slug.toLowerCase(), c])
  );
  const productBySku = new Map(
    products.map((p) => [p.sku.toUpperCase(), p])
  );
  const productByName = new Map(
    products.map((p) => [p.name.toLowerCase(), p])
  );
  const customerByName = new Map(
    customers.map((c) => [c.name.toLowerCase(), c])
  );

  const groupedOrders = new Map();
  const errors = [];
  let createdProductsCount = 0;
  let validRowCount = 0;

  for (let idx = 0; idx < parsedRows.length; idx += 1) {
    const rowNumber = idx + 2;
    const norm = normalizeRowKeys(parsedRows[idx]);

    try {
      const dateStr = getField(norm, ['orderdate', 'date', 'saledate']);
      const parsedDate = new Date(dateStr);
      if (!dateStr || Number.isNaN(parsedDate.getTime())) {
        throw new Error('Valid orderDate (YYYY-MM-DD) is required');
      }

      const rawQty = Number(getField(norm, ['quantity', 'qty', 'units']));
      if (!Number.isInteger(rawQty) || rawQty < 1) {
        throw new Error('quantity must be a positive integer');
      }

      const rawPaise = getField(norm, ['unitpricepaise', 'pricepaise']);
      const rawMajor = getField(norm, ['unitprice', 'price', 'sellingprice']);
      let unitPricePaise = 0;
      if (rawPaise !== '') {
        unitPricePaise = Math.round(Number(rawPaise));
      } else if (rawMajor !== '') {
        unitPricePaise = Math.round(Number(rawMajor) * 100);
      } else {
        unitPricePaise = NaN;
      }

      const skuRaw = getField(norm, ['sku', 'productsku', 'itemcode']).toUpperCase();
      const prodNameRaw = getField(norm, ['productname', 'product', 'item', 'itemname']);
      const categoryRaw = getField(norm, ['category', 'categoryname']) || 'Imported Catalog';

      if (!skuRaw && !prodNameRaw) {
        throw new Error('sku or productName is required');
      }

      let product =
        (skuRaw && productBySku.get(skuRaw)) ||
        (prodNameRaw && productByName.get(prodNameRaw.toLowerCase()));

      if (Number.isNaN(unitPricePaise) || unitPricePaise < 0) {
        if (product) {
          unitPricePaise = product.sellingPricePaise;
        } else {
          throw new Error('unitPrice (or unitPricePaise) must be a valid non-negative number');
        }
      }

      const rawTaxBps = getField(norm, ['taxratebps']);
      const rawTaxPct = getField(norm, ['taxratepercent', 'taxrate', 'gstpercent', 'tax']);
      let taxRateBps = 0;
      if (rawTaxBps !== '') {
        taxRateBps = Math.max(0, Math.round(Number(rawTaxBps) || 0));
      } else if (rawTaxPct !== '') {
        taxRateBps = Math.max(0, Math.round((Number(rawTaxPct) || 0) * 100));
      } else if (product) {
        taxRateBps = product.taxRateBps || 0;
      }

      if (!product) {
        const catSlug = slugifyCategory(categoryRaw);
        let category =
          categoryByName.get(categoryRaw.toLowerCase()) ||
          categoryBySlug.get(catSlug);
        if (!category) {
          category = await Category.create({
            companyId,
            name: categoryRaw,
            slug: catSlug,
            status: 'active',
          });
          categoryByName.set(category.name.toLowerCase(), category);
          categoryBySlug.set(category.slug.toLowerCase(), category);
        }

        const generatedSku =
          skuRaw ||
          `IMP-${generateRandomToken(3).toUpperCase()}`;
        const finalName = prodNameRaw || generatedSku;
        product = await Product.create({
          companyId,
          categoryId: category._id,
          sku: generatedSku,
          name: finalName,
          unit: 'pcs',
          costPricePaise: Math.round(unitPricePaise * 0.65),
          sellingPricePaise: unitPricePaise,
          taxRateBps,
          status: 'active',
        });
        productBySku.set(product.sku.toUpperCase(), product);
        productByName.set(product.name.toLowerCase(), product);
        createdProductsCount += 1;
      }

      const custNameRaw =
        getField(norm, ['customername', 'customer', 'buyer']) ||
        'Imported Walk-in Customer';
      let customer = customerByName.get(custNameRaw.toLowerCase());
      if (!customer) {
        customer = await Customer.create({
          companyId,
          name: custNameRaw,
          customerCode: `IMP-CUST-${generateRandomToken(3).toUpperCase()}`,
          type: 'retail',
          status: 'active',
        });
        customerByName.set(customer.name.toLowerCase(), customer);
      }

      const channelRaw = (getField(norm, ['channel']) || 'direct').toLowerCase();
      const channel = VALID_CHANNELS.has(channelRaw) ? channelRaw : 'direct';

      const methodRaw = (
        getField(norm, ['paymentmethod', 'method', 'paymentmode']) || 'cash'
      ).toLowerCase();
      const paymentMethod = VALID_METHODS.has(methodRaw) ? methodRaw : 'cash';

      const orderNumberRaw = getField(norm, ['ordernumber', 'orderno', 'invoiceno']).toUpperCase();
      const groupKey =
        orderNumberRaw ||
        `IMP-${parsedDate.toISOString().slice(0, 10).replace(/-/g, '')}-${rowNumber}-${generateRandomToken(2).toUpperCase()}`;

      const lineSubtotal = unitPricePaise * rawQty;
      const lineTax = Math.round((lineSubtotal * taxRateBps) / 10000);
      const lineTotal = lineSubtotal + lineTax;

      if (!groupedOrders.has(groupKey)) {
        groupedOrders.set(groupKey, {
          orderNumber: groupKey,
          orderDate: parsedDate,
          customer,
          channel,
          paymentMethod,
          items: [],
          subtotalPaise: 0,
          taxTotalPaise: 0,
          grandTotalPaise: 0,
        });
      }

      const entry = groupedOrders.get(groupKey);
      entry.items.push({
        productId: product._id,
        productName: product.name,
        sku: product.sku,
        quantity: rawQty,
        unitPricePaise,
        discountPaise: 0,
        taxRateBps,
        lineTotalPaise: lineTotal,
      });
      entry.subtotalPaise += lineSubtotal;
      entry.taxTotalPaise += lineTax;
      entry.grandTotalPaise += lineTotal;
      validRowCount += 1;
    } catch (err) {
      errors.push({ row: rowNumber, message: err.message });
    }
  }

  const candidateOrderNumbers = Array.from(groupedOrders.keys());
  const existingOrders = candidateOrderNumbers.length
    ? await Order.find({
        companyId,
        orderNumber: { $in: candidateOrderNumbers },
      })
        .select('orderNumber')
        .lean()
    : [];
  const existingNumSet = new Set(existingOrders.map((o) => o.orderNumber));

  const ordersToInsert = [];
  const invoicesToInsert = [];
  const paymentsToInsert = [];

  for (const entry of groupedOrders.values()) {
    if (existingNumSet.has(entry.orderNumber)) {
      errors.push({
        row: 0,
        message: `Order number '${entry.orderNumber}' already exists and was skipped`,
      });
      continue;
    }

    const orderId = new mongoose.Types.ObjectId();
    const invoiceId = new mongoose.Types.ObjectId();
    const suffix = generateRandomToken(3).toUpperCase();

    ordersToInsert.push({
      _id: orderId,
      companyId,
      customerId: entry.customer._id,
      warehouseId: defaultWarehouse._id,
      orderNumber: entry.orderNumber,
      channel: entry.channel,
      orderDate: entry.orderDate,
      items: entry.items,
      subtotalPaise: entry.subtotalPaise,
      discountTotalPaise: 0,
      taxTotalPaise: entry.taxTotalPaise,
      grandTotalPaise: entry.grandTotalPaise,
      paidAmountPaise: entry.grandTotalPaise,
      paymentStatus: 'paid',
      status: 'completed',
      invoiceId,
      stockDeducted: false,
      createdBy: actorId,
      notes: 'Imported historical sales CSV',
      createdAt: entry.orderDate,
      updatedAt: entry.orderDate,
    });

    invoicesToInsert.push({
      _id: invoiceId,
      companyId,
      orderId,
      customerId: entry.customer._id,
      invoiceNumber: `INV-${entry.orderNumber}-${suffix}`,
      issueDate: entry.orderDate,
      dueDate: entry.orderDate,
      customerSnapshot: {
        name: entry.customer.name,
      },
      companySnapshot: {
        name: company.name,
        currency: company.currency || 'INR',
      },
      items: entry.items.map(({ discountPaise, ...invItem }) => invItem),
      subtotalPaise: entry.subtotalPaise,
      discountTotalPaise: 0,
      taxTotalPaise: entry.taxTotalPaise,
      grandTotalPaise: entry.grandTotalPaise,
      amountPaidPaise: entry.grandTotalPaise,
      balanceDuePaise: 0,
      status: 'paid',
      createdBy: actorId,
      createdAt: entry.orderDate,
      updatedAt: entry.orderDate,
    });

    paymentsToInsert.push({
      companyId,
      invoiceId,
      orderId,
      customerId: entry.customer._id,
      type: 'payment',
      direction: 'inbound',
      paymentNumber: `PAY-${entry.orderNumber}-${suffix}`,
      method: entry.paymentMethod,
      amountPaise: entry.grandTotalPaise,
      paidAt: entry.orderDate,
      status: 'completed',
      recordedBy: actorId,
      notes: 'Historical CSV sales import',
      createdAt: entry.orderDate,
      updatedAt: entry.orderDate,
    });
  }

  for (let i = 0; i < ordersToInsert.length; i += 300) {
    await Promise.all([
      Order.insertMany(ordersToInsert.slice(i, i + 300)),
      Invoice.insertMany(invoicesToInsert.slice(i, i + 300)),
      Payment.insertMany(paymentsToInsert.slice(i, i + 300)),
    ]);
  }

  await AuditLog.create({
    companyId,
    actorId,
    action: 'order.import_history_csv',
    resource: 'orders',
    status: ordersToInsert.length > 0 ? 'success' : 'failure',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
    metadata: {
      importedOrdersCount: ordersToInsert.length,
      validRowCount,
      createdProductsCount,
      errorCount: errors.length,
    },
  });

  return {
    importedOrdersCount: ordersToInsert.length,
    importedRowsCount: validRowCount,
    createdProductsCount,
    errorCount: errors.length,
    errors: errors.slice(0, 50),
  };
}

module.exports = {
  getPastSalesCsvTemplate,
  importHistoricalSalesCsv,
};
