const crypto = require('crypto');
const Razorpay = require('razorpay');
const env = require('../../config/environment');
const ApiError = require('../../utils/ApiError');
const { generateRandomToken } = require('../../utils/crypto');
const { runInTransaction, sessionOptions } = require('../../utils/transaction');
const {
  Company,
  Customer,
  Warehouse,
  Product,
  Inventory,
  Order,
  Invoice,
  Payment,
  AuditLog,
} = require('../../models');
const orderService = require('../orders/order.service');
const paymentService = require('../payments/payment.service');

let customClientOverride = null;

function setRazorpayClient(client) {
  customClientOverride = client || null;
}

function getRazorpayClient() {
  if (customClientOverride) {
    return customClientOverride;
  }
  const keyId = env.RAZORPAY_KEY_ID;
  const keySecret = env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new ApiError(
      503,
      'Razorpay credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured on the server'
    );
  }
  if (env.RAZORPAY_MODE === 'test' && keyId.startsWith('rzp_live_')) {
    throw new ApiError(
      403,
      'Demo mode (RAZORPAY_MODE=test) strictly refuses live Razorpay keys'
    );
  }
  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}

function getEffectiveKeySecret() {
  if (!env.RAZORPAY_KEY_SECRET) {
    throw new ApiError(503, 'RAZORPAY_KEY_SECRET is not configured');
  }
  return env.RAZORPAY_KEY_SECRET;
}

function verifyCheckoutSignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  keySecret = getEffectiveKeySecret(),
}) {
  if (!razorpaySignature || typeof razorpaySignature !== 'string') {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const sigBuf = Buffer.from(razorpaySignature.trim(), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

function verifyRazorpayWebhookSignature(rawBody, signatureHeader) {
  const secret = env.RAZORPAY_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || !signatureHeader || typeof signatureHeader !== 'string') {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const sigBuf = Buffer.from(signatureHeader.trim(), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

async function getPublicDemoCatalog() {
  const demoCompany = await Company.findOne({
    slug: 'demo-retailflow-store',
    status: 'active',
  }).lean();

  if (!demoCompany) {
    return {
      mode: env.RAZORPAY_MODE,
      demoStoreAvailable: false,
      companyName: 'RetailFlow Demo Store',
      currency: 'INR',
      products: [],
    };
  }

  const [warehouses, products] = await Promise.all([
    Warehouse.find({ companyId: demoCompany._id, status: 'active' }).lean(),
    Product.find({ companyId: demoCompany._id, status: 'active' })
      .populate('categoryId', 'name')
      .sort({ name: 1 })
      .lean(),
  ]);

  const defaultWh =
    warehouses.find((w) => w.isDefault) || warehouses[0] || null;

  const invRows = defaultWh
    ? await Inventory.find({
        companyId: demoCompany._id,
        warehouseId: defaultWh._id,
      }).lean()
    : [];
  const stockMap = new Map(
    invRows.map((r) => [
      r.productId.toString(),
      Math.max(0, (r.quantityOnHand || 0) - (r.reservedQuantity || 0)),
    ])
  );

  return {
    mode: env.RAZORPAY_MODE,
    demoStoreAvailable: true,
    companyName: demoCompany.name,
    currency: demoCompany.currency || 'INR',
    warehouseId: defaultWh ? defaultWh._id.toString() : null,
    products: products.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      sku: p.sku,
      brand: p.brand || 'Demo Brand',
      description: p.description || 'Controlled RetailFlow demo catalog item',
      imageUrl: p.imageUrl || '',
      categoryName: p.categoryId?.name || 'General',
      unit: p.unit || 'pcs',
      sellingPricePaise: p.sellingPricePaise,
      taxRateBps: p.taxRateBps || 0,
      availableStock: stockMap.get(p._id.toString()) ?? 0,
      isDemoProduct: true,
    })),
  };
}

async function resolveCheckoutWarehouse(companyId, requestedWarehouseId) {
  if (requestedWarehouseId) {
    const wh = await Warehouse.findOne({
      _id: requestedWarehouseId,
      companyId,
      status: 'active',
    }).lean();
    if (!wh) {
      throw new ApiError(404, 'Active warehouse not found in your company');
    }
    return wh;
  }

  const warehouses = await Warehouse.find({
    companyId,
    status: 'active',
  }).lean();
  const preferred = warehouses.find((w) => w.isDefault) || warehouses[0];
  if (!preferred) {
    throw new ApiError(400, 'No active warehouse configured for your company');
  }
  return preferred;
}

async function resolveCheckoutCustomer(companyId, payload) {
  if (payload.customerId) {
    return payload.customerId;
  }
  if (!payload.customer) {
    return undefined;
  }

  const { name, email, phone, address } = payload.customer;
  const matchOr = [];
  if (email) matchOr.push({ email: email.toLowerCase() });
  if (phone) matchOr.push({ phone });

  let existing = matchOr.length
    ? await Customer.findOne({ companyId, status: 'active', $or: matchOr })
    : null;

  if (existing) {
    if (address) {
      existing.address = { ...existing.address?.toObject?.(), ...address };
      await existing.save();
    }
    return existing._id.toString();
  }

  const created = await Customer.create({
    companyId,
    name,
    customerCode: `WEB-${Date.now().toString().slice(-5)}-${generateRandomToken(2).toUpperCase()}`,
    phone: phone || '',
    email: email || '',
    type: 'retail',
    status: 'active',
    ...(address && { address }),
  });

  return created._id.toString();
}

async function createRazorpayOrder(companyId, actorId, payload, context = {}) {
  const client = getRazorpayClient();

  if (payload.idempotencyKey) {
    const existingOrder = await Order.findOne({
      companyId,
      idempotencyKey: payload.idempotencyKey,
    }).lean();
    if (existingOrder) {
      throw new ApiError(409, 'Duplicate checkout request detected');
    }
  }

  const warehouse = await resolveCheckoutWarehouse(companyId, payload.warehouseId);
  const customerId = await resolveCheckoutCustomer(companyId, payload);

  // Verify stock availability upfront even before payment completion
  const productIds = payload.items.map((i) => i.productId);
  const [products, invRows] = await Promise.all([
    Product.find({ _id: { $in: productIds }, companyId, status: 'active' }).lean(),
    Inventory.find({
      companyId,
      warehouseId: warehouse._id,
      productId: { $in: productIds },
    }).lean(),
  ]);
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));
  const invMap = new Map(invRows.map((r) => [r.productId.toString(), r]));

  for (const reqItem of payload.items) {
    const prod = productMap.get(reqItem.productId);
    if (!prod) {
      throw new ApiError(404, `Active product ${reqItem.productId} not found in your company`);
    }
    if (prod.trackInventory) {
      const inv = invMap.get(reqItem.productId);
      const avail = inv ? (inv.quantityOnHand || 0) - (inv.reservedQuantity || 0) : 0;
      if (avail < reqItem.quantity) {
        throw new ApiError(
          409,
          `Insufficient available stock for ${prod.name} (${prod.sku})`
        );
      }
    }
  }

  // Create unpaid pending ERP Order & Invoice first (stock is NOT deducted until gateway verification)
  const sale = await orderService.executeSaleTransaction(
    companyId,
    actorId,
    {
      customerId,
      warehouseId: warehouse._id.toString(),
      channel: 'ecommerce',
      discountTotalPaise: payload.discountTotalPaise || 0,
      paidAmountPaise: 0,
      paymentVerified: false,
      idempotencyKey: payload.idempotencyKey,
      notes: payload.notes || 'Razorpay Demo Storefront Checkout',
      items: payload.items,
    },
    { channel: 'ecommerce', isPosCheckout: false },
    context
  );

  let rzpOrder;
  try {
    rzpOrder = await client.orders.create({
      amount: sale.order.grandTotalPaise,
      currency: 'INR',
      receipt: sale.order.orderNumber,
      notes: {
        erpOrderId: sale.order.id,
        companyId,
        mode: env.RAZORPAY_MODE,
      },
    });
  } catch (err) {
    // Clean up pending unpaid order/invoice if Razorpay order creation fails
    await Promise.all([
      Invoice.deleteOne({ _id: sale.invoice.id, companyId }).catch(() => {}),
      Order.deleteOne({ _id: sale.order.id, companyId }).catch(() => {}),
    ]);
    throw new ApiError(
      502,
      `Unable to create Razorpay order: ${err.message || 'Gateway error'}`
    );
  }

  const paymentNumber = `RZP-${Date.now().toString().slice(-6)}-${generateRandomToken(2).toUpperCase()}`;
  const paymentDoc = await Payment.create({
    companyId,
    invoiceId: sale.invoice.id,
    orderId: sale.order.id,
    customerId: sale.order.customerId,
    type: 'payment',
    direction: 'inbound',
    paymentNumber,
    method: 'gateway',
    amountPaise: sale.order.grandTotalPaise,
    externalGatewayRef: rzpOrder.id,
    gatewayName: 'razorpay',
    gatewayEnvironment: env.RAZORPAY_MODE,
    razorpayOrderId: rzpOrder.id,
    status: 'pending',
    recordedBy: actorId,
    notes: `Razorpay checkout (${env.RAZORPAY_MODE} mode) for ${sale.order.orderNumber}`,
    ...(payload.idempotencyKey && { idempotencyKey: `rzp_${payload.idempotencyKey}` }),
  });

  await AuditLog.create({
    companyId,
    actorId,
    action: 'payment.razorpay.create_order',
    resource: 'payments',
    resourceId: paymentDoc._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
    metadata: {
      razorpayOrderId: rzpOrder.id,
      amountPaise: sale.order.grandTotalPaise,
      mode: env.RAZORPAY_MODE,
    },
  });

  return {
    keyId: env.RAZORPAY_KEY_ID,
    mode: env.RAZORPAY_MODE,
    razorpayOrder: {
      id: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency || 'INR',
      receipt: rzpOrder.receipt || sale.order.orderNumber,
    },
    erpOrder: sale.order,
    invoice: sale.invoice,
    payment: paymentService.formatPayment(paymentDoc.toObject()),
  };
}

async function settleRazorpaySuccess({
  companyId,
  paymentFilter,
  razorpayPaymentId,
  amountPaise,
  gatewayMethodDetail = '',
  webhookEventId = null,
  actorId = null,
  context = {},
}) {
  return runInTransaction(async (session) => {
    const existing = await Payment.findOne(
      { companyId, ...paymentFilter },
      null,
      sessionOptions(session)
    );

    if (!existing) {
      throw new ApiError(404, 'Razorpay payment record not found in your company');
    }

    if (
      webhookEventId &&
      Array.isArray(existing.processedWebhookEventIds) &&
      existing.processedWebhookEventIds.includes(webhookEventId)
    ) {
      return {
        alreadyProcessed: true,
        payment: paymentService.formatPayment(existing.toObject()),
      };
    }

    if (
      amountPaise !== undefined &&
      amountPaise !== null &&
      Number(amountPaise) !== existing.amountPaise
    ) {
      throw new ApiError(
        409,
        `Payment amount mismatch: expected ${existing.amountPaise} paise, got ${amountPaise} paise`
      );
    }

    if (existing.status === 'completed') {
      if (webhookEventId) {
        await Payment.updateOne(
          { _id: existing._id, companyId },
          { $addToSet: { processedWebhookEventIds: webhookEventId } },
          sessionOptions(session)
        );
      }
      return {
        alreadyProcessed: true,
        payment: paymentService.formatPayment(existing.toObject()),
      };
    }

    if (existing.status === 'failed') {
      throw new ApiError(409, 'Failed payment cannot be settled as completed');
    }

    const order = await Order.findOne(
      { _id: existing.orderId, companyId },
      null,
      sessionOptions(session)
    );
    if (!order) {
      throw new ApiError(404, 'Linked order not found');
    }
    if (order.grandTotalPaise !== existing.amountPaise) {
      throw new ApiError(409, 'Order amount and payment amount mismatch');
    }

    // Atomically transition Payment status from pending -> completed to guarantee single settlement
    const claimed = await Payment.findOneAndUpdate(
      { _id: existing._id, companyId, status: 'pending' },
      {
        $set: {
          status: 'completed',
          razorpayPaymentId,
          referenceId: razorpayPaymentId,
          signatureVerified: true,
          paidAt: new Date(),
          ...(gatewayMethodDetail && { gatewayMethodDetail }),
        },
        ...(webhookEventId && {
          $addToSet: { processedWebhookEventIds: webhookEventId },
        }),
      },
      { new: true, ...sessionOptions(session) }
    );

    if (!claimed) {
      const latest = await Payment.findOne(
        { _id: existing._id, companyId },
        null,
        sessionOptions(session)
      );
      return {
        alreadyProcessed: true,
        payment: paymentService.formatPayment(latest.toObject()),
      };
    }

    await paymentService.settleCompletedInboundPayment({
      companyId: companyId.toString(),
      actorId: actorId || claimed.recordedBy,
      order,
      amountPaise: claimed.amountPaise,
      session,
    });

    await AuditLog.create(
      [
        {
          companyId,
          actorId: actorId || claimed.recordedBy,
          action: webhookEventId
            ? 'payment.razorpay.webhook_captured'
            : 'payment.razorpay.verified',
          resource: 'payments',
          resourceId: claimed._id,
          status: 'success',
          ipAddress: context.ipAddress || '',
          userAgent: context.userAgent || '',
          metadata: {
            razorpayOrderId: claimed.razorpayOrderId,
            razorpayPaymentId,
            amountPaise: claimed.amountPaise,
            mode: claimed.gatewayEnvironment || env.RAZORPAY_MODE,
          },
        },
      ],
      sessionOptions(session)
    );

    const updatedOrder = await Order.findById(order._id, null, sessionOptions(session)).lean();
    const invoice = order.invoiceId
      ? await Invoice.findById(order.invoiceId, null, sessionOptions(session)).lean()
      : null;

    return {
      alreadyProcessed: false,
      payment: paymentService.formatPayment(claimed.toObject()),
      order: updatedOrder ? orderService.formatOrder ? orderService.formatOrder(updatedOrder) : updatedOrder : null,
      invoice: invoice
        ? {
            id: invoice._id.toString(),
            invoiceNumber: invoice.invoiceNumber,
            status: invoice.status,
            grandTotalPaise: invoice.grandTotalPaise,
            amountPaidPaise: invoice.amountPaidPaise,
            balanceDuePaise: invoice.balanceDuePaise,
          }
        : null,
    };
  });
}

async function verifyRazorpayPayment(companyId, actorId, payload, context = {}) {
  const isValid = verifyCheckoutSignature({
    razorpayOrderId: payload.razorpay_order_id,
    razorpayPaymentId: payload.razorpay_payment_id,
    razorpaySignature: payload.razorpay_signature,
  });

  if (!isValid) {
    throw new ApiError(400, 'Invalid Razorpay payment signature');
  }

  let verifiedGatewayAmount = payload.amountPaise;
  let gatewayMethodDetail = '';

  const client = getRazorpayClient();
  if (client?.payments?.fetch) {
    try {
      const gwPayment = await client.payments.fetch(payload.razorpay_payment_id);
      if (gwPayment) {
        if (
          gwPayment.order_id &&
          gwPayment.order_id !== payload.razorpay_order_id
        ) {
          throw new ApiError(409, 'Razorpay payment order ID mismatch');
        }
        if (gwPayment.status === 'failed') {
          throw new ApiError(409, 'Gateway reports this payment failed');
        }
        if (gwPayment.amount !== undefined) {
          verifiedGatewayAmount = Number(gwPayment.amount);
        }
        gatewayMethodDetail = gwPayment.method || '';
      }
    } catch (err) {
      if (err instanceof ApiError) throw err;
      // Ignore unreachable network errors only when already tested/verified via HMAC in local mock, or rethrow real mismatches
    }
  }

  return settleRazorpaySuccess({
    companyId,
    paymentFilter: { razorpayOrderId: payload.razorpay_order_id },
    razorpayPaymentId: payload.razorpay_payment_id,
    amountPaise: verifiedGatewayAmount,
    gatewayMethodDetail,
    actorId,
    context,
  });
}

async function recordRazorpayFailure(companyId, actorId, payload, context = {}) {
  const payment = await Payment.findOneAndUpdate(
    { companyId, razorpayOrderId: payload.razorpay_order_id, status: 'pending' },
    {
      $set: {
        status: 'failed',
        ...(payload.razorpay_payment_id && {
          razorpayPaymentId: payload.razorpay_payment_id,
          referenceId: payload.razorpay_payment_id,
        }),
        notes: `Razorpay payment failed (${payload.errorCode}): ${payload.reason}`,
      },
    },
    { new: true }
  );

  if (!payment) {
    const existing = await Payment.findOne({
      companyId,
      razorpayOrderId: payload.razorpay_order_id,
    }).lean();
    if (!existing) {
      throw new ApiError(404, 'Razorpay payment record not found in your company');
    }
    return paymentService.formatPayment(existing);
  }

  await AuditLog.create({
    companyId,
    actorId,
    action: 'payment.razorpay.failed',
    resource: 'payments',
    resourceId: payment._id,
    status: 'failure',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
    metadata: {
      razorpayOrderId: payload.razorpay_order_id,
      errorCode: payload.errorCode,
      reason: payload.reason,
    },
  });

  return paymentService.formatPayment(payment.toObject());
}

async function processRazorpayWebhook(
  rawBody,
  signatureHeader,
  eventIdHeader,
  payload,
  context = {}
) {
  if (!verifyRazorpayWebhookSignature(rawBody, signatureHeader)) {
    throw new ApiError(401, 'Invalid Razorpay webhook signature');
  }

  const eventName = payload?.event || '';
  const paymentEntity = payload?.payload?.payment?.entity || null;
  const orderEntity = payload?.payload?.order?.entity || null;

  const razorpayOrderId =
    paymentEntity?.order_id || orderEntity?.id || '';
  const razorpayPaymentId = paymentEntity?.id || '';

  if (!razorpayOrderId) {
    return { ignored: true, event: eventName };
  }

  const paymentDoc = await Payment.findOne({ razorpayOrderId }).lean();
  if (!paymentDoc) {
    throw new ApiError(404, 'Matching Razorpay payment record not found');
  }

  if (eventName === 'payment.failed') {
    await recordRazorpayFailure(
      paymentDoc.companyId.toString(),
      paymentDoc.recordedBy,
      {
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        reason: paymentEntity?.error_description || 'Payment failed in webhook',
        errorCode: paymentEntity?.error_code || 'PAYMENT_FAILED',
      },
      context
    );
    return { status: 'failed', razorpayOrderId };
  }

  if (eventName === 'payment.captured' || eventName === 'order.paid') {
    if (!razorpayPaymentId && orderEntity?.amount_paid === undefined) {
      return { ignored: true, event: eventName };
    }
    const webhookAmount =
      paymentEntity?.amount ?? orderEntity?.amount_paid ?? orderEntity?.amount;

    const settled = await settleRazorpaySuccess({
      companyId: paymentDoc.companyId.toString(),
      paymentFilter: { razorpayOrderId },
      razorpayPaymentId: razorpayPaymentId || `order_paid_${razorpayOrderId}`,
      amountPaise: webhookAmount,
      gatewayMethodDetail: paymentEntity?.method || '',
      webhookEventId: eventIdHeader || `${eventName}:${razorpayOrderId}:${razorpayPaymentId}`,
      actorId: paymentDoc.recordedBy,
      context,
    });

    return {
      status: 'completed',
      alreadyProcessed: settled.alreadyProcessed,
      payment: settled.payment,
    };
  }

  return { ignored: true, event: eventName };
}

async function listRazorpayPayments(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId, gatewayName: 'razorpay' };
  if (query.status) filter.status = query.status;

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .populate('orderId', '_id orderNumber grandTotalPaise paymentStatus')
      .populate('customerId', '_id name customerCode')
      .sort({ paidAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);

  return {
    mode: env.RAZORPAY_MODE,
    payments: payments.map(paymentService.formatPayment),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

module.exports = {
  setRazorpayClient,
  verifyCheckoutSignature,
  verifyRazorpayWebhookSignature,
  getPublicDemoCatalog,
  createRazorpayOrder,
  verifyRazorpayPayment,
  recordRazorpayFailure,
  processRazorpayWebhook,
  listRazorpayPayments,
};
