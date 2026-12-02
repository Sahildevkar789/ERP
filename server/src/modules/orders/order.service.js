const mongoose = require('mongoose');
const ApiError = require('../../utils/ApiError');
const { generateRandomToken } = require('../../utils/crypto');
const { runInTransaction, sessionOptions } = require('../../utils/transaction');
const { applyAtomicInventoryDelta } = require('../inventory/inventory.service');
const {
  Company,
  Customer,
  Warehouse,
  Product,
  Inventory,
  Order,
  Invoice,
  Payment,
  StockMovement,
  AuditLog,
  MarketingCampaign,
  MarketingAttribution,
} = require('../../models');

function formatOrder(o) {
  const customer =
    o.customerId && typeof o.customerId === 'object' && o.customerId._id
      ? {
          id: o.customerId._id.toString(),
          name: o.customerId.name,
          customerCode: o.customerId.customerCode,
          phone: o.customerId.phone || '',
        }
      : null;

  const warehouse =
    o.warehouseId && typeof o.warehouseId === 'object' && o.warehouseId._id
      ? {
          id: o.warehouseId._id.toString(),
          name: o.warehouseId.name,
          code: o.warehouseId.code,
        }
      : null;

  return {
    id: o._id.toString(),
    companyId: o.companyId.toString(),
    orderNumber: o.orderNumber,
    channel: o.channel,
    customerId: customer ? customer.id : o.customerId?.toString(),
    customer,
    warehouseId: warehouse ? warehouse.id : o.warehouseId?.toString(),
    warehouse,
    orderDate: o.orderDate,
    items: (o.items || []).map((i) => ({
      productId: i.productId?.toString(),
      productName: i.productName,
      sku: i.sku,
      quantity: i.quantity,
      unitPricePaise: i.unitPricePaise,
      discountPaise: i.discountPaise || 0,
      taxRateBps: i.taxRateBps || 0,
      lineTotalPaise: i.lineTotalPaise,
    })),
    subtotalPaise: o.subtotalPaise,
    discountTotalPaise: o.discountTotalPaise,
    taxTotalPaise: o.taxTotalPaise,
    grandTotalPaise: o.grandTotalPaise,
    paidAmountPaise: o.paidAmountPaise,
    paymentStatus: o.paymentStatus,
    status: o.status,
    invoiceId: o.invoiceId ? o.invoiceId.toString() : null,
    stockDeducted: Boolean(o.stockDeducted),
    utmSource: o.utmSource || '',
    utmMedium: o.utmMedium || '',
    utmCampaign: o.utmCampaign || '',
    utmContent: o.utmContent || '',
    isTest: Boolean(o.isTest),
    notes: o.notes || '',
    cancelledAt: o.cancelledAt,
    cancelReason: o.cancelReason || '',
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

async function resolveOrCreateWalkInCustomer(companyId, customerId, session) {
  if (customerId) {
    const customer = await Customer.findOne(
      { _id: customerId, companyId, status: 'active' },
      null,
      sessionOptions(session)
    );
    if (!customer) {
      throw new ApiError(404, 'Active customer not found in your company');
    }
    return customer;
  }

  let walkIn = await Customer.findOne(
    { companyId, type: 'walk_in', status: 'active' },
    null,
    sessionOptions(session)
  );
  if (!walkIn) {
    const [created] = await Customer.create(
      [
        {
          companyId,
          name: 'Walk-in Customer',
          customerCode: `WALKIN-${generateRandomToken(2).toUpperCase()}`,
          type: 'walk_in',
          status: 'active',
        },
      ],
      sessionOptions(session)
    );
    walkIn = created;
  }
  return walkIn;
}

async function listPosProducts(companyId, query = {}) {
  const filter = { companyId, status: 'active' };
  if (query.q) {
    const escaped = String(query.q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { sku: { $regex: escaped, $options: 'i' } },
      { barcode: { $regex: escaped, $options: 'i' } },
    ];
  }

  const limit = Math.min(50, Math.max(1, Number(query.limit) || 25));
  const products = await Product.find(filter)
    .populate('categoryId', '_id name')
    .sort({ name: 1 })
    .limit(limit)
    .lean();

  let stockByProduct = new Map();
  if (query.warehouseId) {
    const invRows = await Inventory.find({
      companyId,
      warehouseId: query.warehouseId,
      productId: { $in: products.map((p) => p._id) },
    }).lean();

    stockByProduct = new Map(
      invRows.map((row) => [
        row.productId.toString(),
        {
          quantityOnHand: row.quantityOnHand,
          reservedQuantity: row.reservedQuantity,
          availableQuantity: row.quantityOnHand - row.reservedQuantity,
        },
      ])
    );
  }

  return products.map((p) => {
    const stock = stockByProduct.get(p._id.toString()) || {
      quantityOnHand: 0,
      reservedQuantity: 0,
      availableQuantity: 0,
    };

    return {
      id: p._id.toString(),
      name: p.name,
      sku: p.sku,
      barcode: p.barcode || '',
      unit: p.unit,
      sellingPricePaise: p.sellingPricePaise,
      taxRateBps: p.taxRateBps || 0,
      trackInventory: p.trackInventory,
      categoryName: p.categoryId?.name || '—',
      availableQuantity: stock.availableQuantity,
      quantityOnHand: stock.quantityOnHand,
    };
  });
}

async function listOrders(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId };
  if (query.status) filter.status = query.status;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.channel) filter.channel = query.channel;
  if (query.customerId) filter.customerId = query.customerId;
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.orderNumber = { $regex: escaped, $options: 'i' };
  }

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .populate('customerId', '_id name customerCode phone')
      .populate('warehouseId', '_id name code')
      .sort({ orderDate: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
  ]);

  return {
    orders: orders.map(formatOrder),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getOrderById(companyId, orderId) {
  const order = await Order.findOne({ _id: orderId, companyId })
    .populate('customerId', '_id name customerCode phone email address gstin')
    .populate('warehouseId', '_id name code')
    .lean();

  if (!order) {
    throw new ApiError(404, 'Order not found');
  }

  const [invoice, payments] = await Promise.all([
    Invoice.findOne({ companyId, orderId: order._id }).lean(),
    Payment.find({ companyId, orderId: order._id }).sort({ paidAt: -1 }).lean(),
  ]);

  return {
    order: formatOrder(order),
    invoice: invoice
      ? {
          id: invoice._id.toString(),
          invoiceNumber: invoice.invoiceNumber,
          issueDate: invoice.issueDate,
          grandTotalPaise: invoice.grandTotalPaise,
          amountPaidPaise: invoice.amountPaidPaise,
          balanceDuePaise: invoice.balanceDuePaise,
          status: invoice.status,
          customerSnapshot: invoice.customerSnapshot,
          items: invoice.items,
        }
      : null,
    payments: payments.map((p) => ({
      id: p._id.toString(),
      paymentNumber: p.paymentNumber,
      method: p.method,
      amountPaise: p.amountPaise,
      status: p.status,
      referenceId: p.referenceId,
      paidAt: p.paidAt,
    })),
  };
}

async function executeSaleTransaction(
  companyId,
  actorId,
  payload,
  { channel = 'pos', isPosCheckout = false },
  context = {}
) {
  if (payload.idempotencyKey) {
    const existing = await Order.findOne({
      companyId,
      idempotencyKey: payload.idempotencyKey,
    }).lean();
    if (existing) {
      throw new ApiError(409, 'Duplicate order or checkout request detected');
    }
  }

  return runInTransaction(async (session) => {
    const [company, warehouse] = await Promise.all([
      Company.findById(companyId, null, sessionOptions(session)).lean(),
      Warehouse.findOne(
        { _id: payload.warehouseId, companyId, status: 'active' },
        null,
        sessionOptions(session)
      ).lean(),
    ]);

    if (!company) throw new ApiError(404, 'Company not found');
    if (!warehouse) {
      throw new ApiError(404, 'Active warehouse not found in your company');
    }

    const customer = await resolveOrCreateWalkInCustomer(
      companyId,
      payload.customerId,
      session
    );

    const productIds = payload.items.map((i) => i.productId);
    const products = await Product.find(
      { _id: { $in: productIds }, companyId, status: 'active' },
      null,
      sessionOptions(session)
    ).lean();
    const productMap = new Map(products.map((p) => [p._id.toString(), p]));

    let subtotalPaise = 0;
    let itemDiscountPaise = 0;
    let taxTotalPaise = 0;

    const orderItems = [];
    for (const reqItem of payload.items) {
      const product = productMap.get(reqItem.productId);
      if (!product) {
        throw new ApiError(
          404,
          `Active product ${reqItem.productId} not found in your company`
        );
      }

      const grossLine = product.sellingPricePaise * reqItem.quantity;
      const lineDiscount = reqItem.discountPaise || 0;
      if (lineDiscount > grossLine) {
        throw new ApiError(
          400,
          `Discount for ${product.sku} cannot exceed line subtotal`
        );
      }
      const netLine = grossLine - lineDiscount;
      const taxRateBps = company.settings?.taxEnabled
        ? product.taxRateBps || 0
        : 0;
      const lineTax = Math.round((netLine * taxRateBps) / 10000);
      const lineTotalPaise = netLine + lineTax;

      subtotalPaise += grossLine;
      itemDiscountPaise += lineDiscount;
      taxTotalPaise += lineTax;

      orderItems.push({
        productId: product._id,
        productName: product.name,
        sku: product.sku,
        quantity: reqItem.quantity,
        unitPricePaise: product.sellingPricePaise,
        discountPaise: lineDiscount,
        taxRateBps,
        lineTotalPaise,
      });
    }

    const orderLevelDiscount = payload.discountTotalPaise || 0;
    const discountTotalPaise = itemDiscountPaise + orderLevelDiscount;
    const preOrderDiscountTotal = subtotalPaise - itemDiscountPaise + taxTotalPaise;

    if (orderLevelDiscount > preOrderDiscountTotal) {
      throw new ApiError(400, 'Order discount cannot exceed order total');
    }

    const grandTotalPaise = preOrderDiscountTotal - orderLevelDiscount;

    const rawPaid =
      payload.paidAmountPaise !== undefined
        ? payload.paidAmountPaise
        : isPosCheckout
          ? grandTotalPaise
          : 0;

    if (rawPaid > grandTotalPaise) {
      throw new ApiError(400, 'Paid amount cannot exceed order grand total');
    }

    const isPaymentVerified = payload.paymentVerified !== false;
    const effectivePaidPaise = isPaymentVerified ? rawPaid : 0;

    let paymentStatus = 'unpaid';
    let orderStatus = 'pending_payment';
    if (effectivePaidPaise > 0 && effectivePaidPaise >= grandTotalPaise) {
      paymentStatus = 'paid';
      orderStatus = 'completed';
    } else if (effectivePaidPaise > 0) {
      paymentStatus = 'partial';
      orderStatus = 'partially_paid';
    }

    // Deduct stock ONLY when payment is completed/verified
    const shouldDeductStock =
      paymentStatus === 'paid' || paymentStatus === 'partial';

    const allowNegative = Boolean(company.settings?.allowNegativeInventory);
    const movementsToInsert = [];

    const orderId = new mongoose.Types.ObjectId();
    const orderNumber = `ORD-${Date.now().toString().slice(-6)}-${generateRandomToken(2).toUpperCase()}`;

    if (shouldDeductStock && !allowNegative) {
      const requiredByProduct = new Map();
      for (const item of orderItems) {
        const product = productMap.get(item.productId.toString());
        if (!product.trackInventory) continue;
        const key = product._id.toString();
        requiredByProduct.set(
          key,
          (requiredByProduct.get(key) || 0) + item.quantity
        );
      }

      const invRows = await Inventory.find(
        {
          companyId,
          warehouseId: warehouse._id,
          productId: { $in: Array.from(requiredByProduct.keys()) },
        },
        null,
        sessionOptions(session)
      ).lean();
      const invMap = new Map(
        invRows.map((r) => [r.productId.toString(), r])
      );

      for (const [prodId, neededQty] of requiredByProduct.entries()) {
        const product = productMap.get(prodId);
        const inv = invMap.get(prodId);
        const avail = inv
          ? (inv.quantityOnHand || 0) - (inv.reservedQuantity || 0)
          : 0;
        if (avail < neededQty) {
          throw new ApiError(
            409,
            `Insufficient available stock for ${product.name} (${product.sku}) in ${warehouse.name}`
          );
        }
      }
    }

    // Create Order FIRST so duplicate idempotencyKey fails immediately before stock deductions
    const [order] = await Order.create(
      [
        {
          _id: orderId,
          companyId,
          customerId: customer._id,
          warehouseId: warehouse._id,
          orderNumber,
          channel,
          items: orderItems,
          subtotalPaise,
          discountTotalPaise,
          taxTotalPaise,
          grandTotalPaise,
          paidAmountPaise: effectivePaidPaise,
          paymentStatus,
          status: orderStatus,
          stockDeducted: shouldDeductStock,
          createdBy: actorId,
          utmSource: payload.utmSource || '',
          utmMedium: payload.utmMedium || '',
          utmCampaign: payload.utmCampaign || '',
          utmContent: payload.utmContent || '',
          isTest: Boolean(payload.isTest),
          notes: payload.notes || '',
          ...(payload.idempotencyKey && {
            idempotencyKey: payload.idempotencyKey,
          }),
        },
      ],
      sessionOptions(session)
    );

    const appliedDeltas = [];
    let invoiceCreated = null;
    let paymentCreated = null;

    try {
      if (shouldDeductStock) {
        for (const item of orderItems) {
          const product = productMap.get(item.productId.toString());
          if (!product.trackInventory) continue;

          const stockResult = await applyAtomicInventoryDelta({
            companyId,
            product,
            warehouse,
            delta: -item.quantity,
            allowNegativeInventory: allowNegative,
            session,
          });
          appliedDeltas.push({ product, delta: -item.quantity });

          movementsToInsert.push({
            companyId,
            productId: product._id,
            warehouseId: warehouse._id,
            type: 'sale',
            quantityDelta: -item.quantity,
            balanceBefore: stockResult.balanceBefore,
            balanceAfter: stockResult.balanceAfter,
            unitCostPaise: product.costPricePaise || 0,
            referenceType: 'Order',
            referenceId: orderId,
            reason: `Sale order ${orderNumber}`,
            performedBy: actorId,
            status: 'committed',
          });
        }
      }

      if (movementsToInsert.length > 0) {
        await StockMovement.insertMany(
          movementsToInsert,
          sessionOptions(session)
        );
      }

      const invoicePrefix = company.settings?.invoicePrefix || 'INV';
      const invoiceNumber = `${invoicePrefix}-${Date.now().toString().slice(-6)}-${generateRandomToken(2).toUpperCase()}`;
      const balanceDuePaise = Math.max(0, grandTotalPaise - effectivePaidPaise);
      const invoiceStatus =
        balanceDuePaise === 0
          ? 'paid'
          : effectivePaidPaise > 0
            ? 'partially_paid'
            : 'issued';

      const addressString = [
        customer.address?.line1,
        customer.address?.city,
        customer.address?.state,
        customer.address?.postalCode,
      ]
        .filter(Boolean)
        .join(', ');

      const companyAddressString = [
        company.address?.line1,
        company.address?.city,
        company.address?.state,
        company.address?.postalCode,
      ]
        .filter(Boolean)
        .join(', ');

      const [invoice] = await Invoice.create(
        [
          {
            companyId,
            orderId: order._id,
            customerId: customer._id,
            invoiceNumber,
            customerSnapshot: {
              name: customer.name,
              email: customer.email || '',
              phone: customer.phone || '',
              gstin: customer.gstin || '',
              address: addressString,
            },
            companySnapshot: {
              name: company.name,
              email: company.email || '',
              phone: company.phone || '',
              gstin: company.gstin || '',
              address: companyAddressString,
              currency: company.currency || 'INR',
            },
            items: orderItems.map((i) => ({
              productId: i.productId,
              productName: i.productName,
              sku: i.sku,
              quantity: i.quantity,
              unitPricePaise: i.unitPricePaise,
              taxRateBps: i.taxRateBps,
              lineTotalPaise: i.lineTotalPaise,
            })),
            subtotalPaise,
            discountTotalPaise,
            taxTotalPaise,
            grandTotalPaise,
            amountPaidPaise: effectivePaidPaise,
            balanceDuePaise,
            status: invoiceStatus,
            createdBy: actorId,
          },
        ],
        sessionOptions(session)
      );
      invoiceCreated = invoice;

      order.invoiceId = invoice._id;
      await order.save(sessionOptions(session));

      let payment = null;
      if (effectivePaidPaise > 0) {
        const paymentNumber = `PAY-${Date.now().toString().slice(-6)}-${generateRandomToken(2).toUpperCase()}`;
        const [createdPayment] = await Payment.create(
          [
            {
              companyId,
              invoiceId: invoice._id,
              orderId: order._id,
              customerId: customer._id,
              direction: 'inbound',
              paymentNumber,
              method: payload.paymentMethod || 'cash',
              amountPaise: effectivePaidPaise,
              referenceId: payload.paymentReference || '',
              status: 'completed',
              recordedBy: actorId,
              notes: `Payment for ${orderNumber}`,
            },
          ],
          sessionOptions(session)
        );
        payment = createdPayment;
        paymentCreated = createdPayment;
      }

      await Customer.updateOne(
        { _id: customer._id, companyId },
        {
          $inc: {
            totalSpentPaise: effectivePaidPaise,
            outstandingBalancePaise: balanceDuePaise,
            orderCount: 1,
          },
        },
        sessionOptions(session)
      );

      await AuditLog.create(
        [
          {
            companyId,
            actorId,
            action: isPosCheckout ? 'pos.checkout' : 'order.create',
            resource: 'orders',
            resourceId: order._id,
            status: 'success',
            ipAddress: context.ipAddress || '',
            userAgent: context.userAgent || '',
            metadata: {
              orderNumber,
              grandTotalPaise,
              paymentStatus,
              stockDeducted: shouldDeductStock,
            },
          },
        ],
        sessionOptions(session)
      );

      if (payload.utmCampaign && !payload.isTest) {
        const campaign = await MarketingCampaign.findOne(
          {
            companyId,
            utmCampaign: String(payload.utmCampaign).trim().toLowerCase(),
          },
          '_id utmCampaign',
          sessionOptions(session)
        ).lean();
        if (campaign) {
          await MarketingAttribution.create(
            [
              {
                companyId,
                campaignId: campaign._id,
                recordType: 'utm_order',
                orderId: order._id,
                periodStart: order.orderDate,
                periodEnd: order.orderDate,
                utmSource: payload.utmSource || '',
                utmMedium: payload.utmMedium || '',
                utmCampaign: campaign.utmCampaign,
                attributionModel: 'last_touch_utm',
                recordedBy: actorId,
              },
            ],
            sessionOptions(session)
          );
        }
      }

      const populatedOrder = await Order.findById(order._id)
        .populate('customerId', '_id name customerCode phone')
        .populate('warehouseId', '_id name code')
        .session(session || null)
        .lean();

      return {
        order: formatOrder(populatedOrder),
        invoice: {
          id: invoice._id.toString(),
          invoiceNumber: invoice.invoiceNumber,
          grandTotalPaise: invoice.grandTotalPaise,
          amountPaidPaise: invoice.amountPaidPaise,
          balanceDuePaise: invoice.balanceDuePaise,
          status: invoice.status,
        },
        payment: payment
          ? {
              id: payment._id.toString(),
              paymentNumber: payment.paymentNumber,
              method: payment.method,
              amountPaise: payment.amountPaise,
              status: payment.status,
            }
          : null,
      };
    } catch (error) {
      if (!session) {
        for (const entry of appliedDeltas.reverse()) {
          await applyAtomicInventoryDelta({
            companyId,
            product: entry.product,
            warehouse,
            delta: -entry.delta,
            allowNegativeInventory: allowNegative,
            session: null,
          }).catch(() => {});
        }
        await StockMovement.deleteMany({ companyId, referenceId: orderId }).catch(() => {});
        await MarketingAttribution.deleteMany({ companyId, orderId }).catch(() => {});
        if (paymentCreated) {
          await Payment.deleteOne({ _id: paymentCreated._id, companyId }).catch(() => {});
        }
        if (invoiceCreated) {
          await Invoice.deleteOne({ _id: invoiceCreated._id, companyId }).catch(() => {});
        }
        await Order.deleteOne({ _id: orderId, companyId }).catch(() => {});
      }
      throw error;
    }
  });
}

async function cancelOrder(
  companyId,
  actorId,
  orderId,
  reason = 'Cancelled',
  context = {}
) {
  return runInTransaction(async (session) => {
    const previousOrder = await Order.findOneAndUpdate(
      { _id: orderId, companyId, status: { $ne: 'cancelled' } },
      {
        $set: {
          status: 'cancelled',
          cancelledAt: new Date(),
          cancelReason: reason,
        },
      },
      { new: false, ...sessionOptions(session) }
    );

    if (!previousOrder) {
      const existing = await Order.findOne(
        { _id: orderId, companyId },
        '_id status',
        sessionOptions(session)
      ).lean();
      if (!existing) {
        throw new ApiError(404, 'Order not found');
      }
      throw new ApiError(409, 'Order is already cancelled');
    }

    const order = await Order.findOne(
      { _id: orderId, companyId },
      null,
      sessionOptions(session)
    );

    const warehouse = await Warehouse.findOne(
      { _id: previousOrder.warehouseId, companyId },
      null,
      sessionOptions(session)
    ).lean();

    const appliedReversals = [];
    try {
      if (previousOrder.stockDeducted && warehouse) {
        const products = await Product.find(
          {
            _id: { $in: previousOrder.items.map((i) => i.productId) },
            companyId,
          },
          null,
          sessionOptions(session)
        ).lean();
        const productMap = new Map(products.map((p) => [p._id.toString(), p]));
        const reversalMovements = [];

        for (const item of previousOrder.items) {
          const product = productMap.get(item.productId.toString());
          if (!product || !product.trackInventory) continue;

          const stockResult = await applyAtomicInventoryDelta({
            companyId,
            product,
            warehouse,
            delta: item.quantity,
            allowNegativeInventory: false,
            session,
          });
          appliedReversals.push({ product, delta: item.quantity });

          reversalMovements.push({
            companyId,
            productId: product._id,
            warehouseId: warehouse._id,
            type: 'sales_return',
            quantityDelta: item.quantity,
            balanceBefore: stockResult.balanceBefore,
            balanceAfter: stockResult.balanceAfter,
            unitCostPaise: product.costPricePaise || 0,
            referenceType: 'Order',
            referenceId: previousOrder._id,
            reason: `Order cancelled (${previousOrder.orderNumber}): ${reason}`,
            performedBy: actorId,
            status: 'committed',
          });
        }

        if (reversalMovements.length > 0) {
          await StockMovement.insertMany(
            reversalMovements,
            sessionOptions(session)
          );
        }
      }

      const outstandingOnOrder = Math.max(
        0,
        previousOrder.grandTotalPaise - previousOrder.paidAmountPaise
      );

      if (previousOrder.paidAmountPaise > 0) {
        await Payment.updateMany(
          { companyId, orderId: previousOrder._id, status: 'completed' },
          { $set: { status: 'reversed' } },
          sessionOptions(session)
        );
        order.paymentStatus = 'refunded';
        await order.save(sessionOptions(session));
      }

      if (previousOrder.invoiceId) {
        await Invoice.updateOne(
          { _id: previousOrder.invoiceId, companyId },
          { $set: { status: 'void', balanceDuePaise: 0 } },
          sessionOptions(session)
        );
      }

      await Customer.updateOne(
        { _id: previousOrder.customerId, companyId },
        {
          $inc: {
            totalSpentPaise: -previousOrder.paidAmountPaise,
            outstandingBalancePaise: -outstandingOnOrder,
            orderCount: -1,
          },
        },
        sessionOptions(session)
      );

      await AuditLog.create(
        [
          {
            companyId,
            actorId,
            action: 'order.cancel',
            resource: 'orders',
            resourceId: order._id,
            status: 'success',
            ipAddress: context.ipAddress || '',
            userAgent: context.userAgent || '',
            metadata: { orderNumber: order.orderNumber, reason },
          },
        ],
        sessionOptions(session)
      );

      return formatOrder(order.toObject());
    } catch (error) {
      if (!session) {
        for (const entry of appliedReversals.reverse()) {
          await applyAtomicInventoryDelta({
            companyId,
            product: entry.product,
            warehouse,
            delta: -entry.delta,
            allowNegativeInventory: true,
            session: null,
          }).catch(() => {});
        }
        await Order.updateOne(
          { _id: orderId, companyId },
          {
            $set: {
              status: previousOrder.status,
              paymentStatus: previousOrder.paymentStatus,
              cancelledAt: previousOrder.cancelledAt || null,
              cancelReason: previousOrder.cancelReason || '',
            },
          }
        ).catch(() => {});
      }
      throw error;
    }
  });
}

module.exports = {
  listPosProducts,
  listOrders,
  getOrderById,
  executeSaleTransaction,
  cancelOrder,
};
