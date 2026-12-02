const crypto = require('crypto');
const env = require('../../config/environment');
const ApiError = require('../../utils/ApiError');
const { generateRandomToken } = require('../../utils/crypto');
const { runInTransaction, sessionOptions } = require('../../utils/transaction');
const { applyAtomicInventoryDelta } = require('../inventory/inventory.service');
const {
  Company,
  Order,
  Invoice,
  Payment,
  Customer,
  Warehouse,
  Product,
  StockMovement,
  AuditLog,
} = require('../../models');

function formatPayment(p) {
  const order =
    p.orderId && typeof p.orderId === 'object' && p.orderId._id
      ? {
          id: p.orderId._id.toString(),
          orderNumber: p.orderId.orderNumber,
          grandTotalPaise: p.orderId.grandTotalPaise,
          paymentStatus: p.orderId.paymentStatus,
        }
      : null;

  const customer =
    p.customerId && typeof p.customerId === 'object' && p.customerId._id
      ? {
          id: p.customerId._id.toString(),
          name: p.customerId.name,
          customerCode: p.customerId.customerCode,
        }
      : null;

  return {
    id: p._id.toString(),
    companyId: p.companyId.toString(),
    paymentNumber: p.paymentNumber,
    type: p.type || 'payment',
    direction: p.direction,
    method: p.method,
    amountPaise: p.amountPaise,
    status: p.status,
    referenceId: p.referenceId || '',
    externalGatewayRef: p.externalGatewayRef || '',
    gatewayName: p.gatewayName || '',
    gatewayEnvironment: p.gatewayEnvironment || '',
    razorpayOrderId: p.razorpayOrderId || '',
    razorpayPaymentId: p.razorpayPaymentId || '',
    gatewayMethodDetail: p.gatewayMethodDetail || '',
    signatureVerified: Boolean(p.signatureVerified),
    parentPaymentId: p.parentPaymentId ? p.parentPaymentId.toString() : null,
    orderId: order ? order.id : p.orderId?.toString() || null,
    order,
    invoiceId: p.invoiceId ? p.invoiceId.toString() : null,
    customerId: customer ? customer.id : p.customerId?.toString() || null,
    customer,
    paidAt: p.paidAt,
    notes: p.notes || '',
    createdAt: p.createdAt,
  };
}

async function listPayments(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId };
  if (query.status) filter.status = query.status;
  if (query.method) filter.method = query.method;
  if (query.type) filter.type = query.type;
  if (query.orderId) filter.orderId = query.orderId;
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { paymentNumber: { $regex: escaped, $options: 'i' } },
      { referenceId: { $regex: escaped, $options: 'i' } },
      { externalGatewayRef: { $regex: escaped, $options: 'i' } },
    ];
  }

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
    payments: payments.map(formatPayment),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getPaymentById(companyId, paymentId) {
  const payment = await Payment.findOne({ _id: paymentId, companyId })
    .populate('orderId', '_id orderNumber grandTotalPaise paidAmountPaise paymentStatus status')
    .populate('customerId', '_id name customerCode phone email')
    .populate('recordedBy', '_id name email')
    .lean();

  if (!payment) {
    throw new ApiError(404, 'Payment record not found');
  }

  return {
    payment: {
      ...formatPayment(payment),
      recordedBy: payment.recordedBy
        ? {
            id: payment.recordedBy._id.toString(),
            name: payment.recordedBy.name,
            email: payment.recordedBy.email,
          }
        : null,
    },
  };
}

async function settleCompletedInboundPayment({
  companyId,
  actorId,
  order,
  amountPaise,
  session,
}) {
  // Atomically claim capacity against grandTotalPaise to prevent parallel overpayment races
  const updatedOrder = await Order.findOneAndUpdate(
    {
      _id: order._id,
      companyId,
      status: { $ne: 'cancelled' },
      $expr: {
        $lte: [{ $add: ['$paidAmountPaise', amountPaise] }, '$grandTotalPaise'],
      },
    },
    {
      $inc: { paidAmountPaise: amountPaise },
    },
    {
      new: true,
      ...sessionOptions(session),
    }
  );

  if (!updatedOrder) {
    throw new ApiError(
      409,
      'Payment exceeds remaining order balance or order is cancelled'
    );
  }

  const nextPaid = updatedOrder.paidAmountPaise;
  if (nextPaid >= updatedOrder.grandTotalPaise) {
    updatedOrder.paymentStatus = 'paid';
    updatedOrder.status = 'completed';
  } else {
    updatedOrder.paymentStatus = 'partial';
    updatedOrder.status = 'partially_paid';
  }

  // Deduct inventory if order hadn't deducted stock yet
  if (!updatedOrder.stockDeducted) {
    const [company, warehouse] = await Promise.all([
      Company.findById(companyId, null, sessionOptions(session)).lean(),
      Warehouse.findOne(
        { _id: updatedOrder.warehouseId, companyId },
        null,
        sessionOptions(session)
      ).lean(),
    ]);

    if (warehouse) {
      const products = await Product.find(
        { _id: { $in: updatedOrder.items.map((i) => i.productId) }, companyId },
        null,
        sessionOptions(session)
      ).lean();
      const productMap = new Map(products.map((p) => [p._id.toString(), p]));
      const allowNegative = Boolean(company?.settings?.allowNegativeInventory);
      const movements = [];

      for (const item of updatedOrder.items) {
        const product = productMap.get(item.productId.toString());
        if (!product || !product.trackInventory) continue;

        const stockResult = await applyAtomicInventoryDelta({
          companyId,
          product,
          warehouse,
          delta: -item.quantity,
          allowNegativeInventory: allowNegative,
          session,
        });

        movements.push({
          companyId,
          productId: product._id,
          warehouseId: warehouse._id,
          type: 'sale',
          quantityDelta: -item.quantity,
          balanceBefore: stockResult.balanceBefore,
          balanceAfter: stockResult.balanceAfter,
          unitCostPaise: product.costPricePaise || 0,
          referenceType: 'Order',
          referenceId: updatedOrder._id,
          reason: `Payment settled for order ${updatedOrder.orderNumber}`,
          performedBy: actorId,
          status: 'committed',
        });
      }

      if (movements.length > 0) {
        await StockMovement.insertMany(movements, sessionOptions(session));
      }
      updatedOrder.stockDeducted = true;
    }
  }

  await updatedOrder.save(sessionOptions(session));

  if (updatedOrder.invoiceId) {
    const balanceDue = Math.max(0, updatedOrder.grandTotalPaise - nextPaid);
    await Invoice.updateOne(
      { _id: updatedOrder.invoiceId, companyId },
      {
        $set: {
          amountPaidPaise: nextPaid,
          balanceDuePaise: balanceDue,
          status: balanceDue === 0 ? 'paid' : 'partially_paid',
        },
      },
      sessionOptions(session)
    );
  }

  await Customer.updateOne(
    { _id: updatedOrder.customerId, companyId },
    {
      $inc: {
        totalSpentPaise: amountPaise,
        outstandingBalancePaise: -amountPaise,
      },
    },
    sessionOptions(session)
  );
}

async function createPayment(
  companyId,
  actorId,
  payload,
  { canApproveRefund = false } = {},
  context = {}
) {
  if (payload.type === 'refund' && !canApproveRefund) {
    throw new ApiError(403, 'Forbidden: missing permission to issue refunds');
  }

  if (payload.idempotencyKey) {
    const existing = await Payment.findOne({
      companyId,
      idempotencyKey: payload.idempotencyKey,
    }).lean();
    if (existing) {
      throw new ApiError(409, 'Duplicate payment transaction detected');
    }
  }

  return runInTransaction(async (session) => {
    const order = await Order.findOne(
      { _id: payload.orderId, companyId },
      null,
      sessionOptions(session)
    );
    if (!order) {
      throw new ApiError(404, 'Order not found in your company');
    }

    if (order.status === 'cancelled' && payload.type === 'payment') {
      throw new ApiError(409, 'Cannot record payment for a cancelled order');
    }

    const paymentNumber = `PAY-${Date.now().toString().slice(-6)}-${generateRandomToken(2).toUpperCase()}`;

    if (payload.type === 'refund') {
      if (payload.amountPaise > order.paidAmountPaise) {
        throw new ApiError(
          409,
          `Refund (${payload.amountPaise}) cannot exceed paid amount (${order.paidAmountPaise})`
        );
      }

      const [refund] = await Payment.create(
        [
          {
            companyId,
            invoiceId: order.invoiceId || null,
            orderId: order._id,
            customerId: order.customerId,
            type: 'refund',
            parentPaymentId: payload.parentPaymentId || null,
            direction: 'outbound',
            paymentNumber,
            method: payload.method,
            amountPaise: payload.amountPaise,
            referenceId: payload.referenceId || '',
            externalGatewayRef: payload.externalGatewayRef || '',
            status: 'completed',
            recordedBy: actorId,
            notes: payload.notes || `Refund for ${order.orderNumber}`,
            ...(payload.idempotencyKey && {
              idempotencyKey: payload.idempotencyKey,
            }),
          },
        ],
        sessionOptions(session)
      );

      const nextPaid = order.paidAmountPaise - payload.amountPaise;
      order.paidAmountPaise = nextPaid;
      order.paymentStatus = nextPaid === 0 ? 'refunded' : 'partial';
      await order.save(sessionOptions(session));

      if (order.invoiceId) {
        const balanceDue = Math.max(0, order.grandTotalPaise - nextPaid);
        await Invoice.updateOne(
          { _id: order.invoiceId, companyId },
          {
            $set: {
              amountPaidPaise: nextPaid,
              balanceDuePaise: balanceDue,
              status: nextPaid === 0 ? 'void' : 'partially_paid',
            },
          },
          sessionOptions(session)
        );
      }

      await Customer.updateOne(
        { _id: order.customerId, companyId },
        {
          $inc: {
            totalSpentPaise: -payload.amountPaise,
          },
        },
        sessionOptions(session)
      );

      await AuditLog.create(
        [
          {
            companyId,
            actorId,
            action: 'payment.refund',
            resource: 'payments',
            resourceId: refund._id,
            status: 'success',
            ipAddress: context.ipAddress || '',
            userAgent: context.userAgent || '',
          },
        ],
        sessionOptions(session)
      );

      return formatPayment(refund.toObject());
    }

    // Security rule: Gateway payments cannot be marked completed solely by frontend request
    const resolvedStatus =
      payload.method === 'gateway'
        ? 'pending'
        : payload.status || 'completed';

    if (
      resolvedStatus === 'completed' &&
      order.paidAmountPaise + payload.amountPaise > order.grandTotalPaise
    ) {
      throw new ApiError(
        409,
        `Payment exceeds remaining balance (${order.grandTotalPaise - order.paidAmountPaise} paise remaining)`
      );
    }

    const [payment] = await Payment.create(
      [
        {
          companyId,
          invoiceId: order.invoiceId || null,
          orderId: order._id,
          customerId: order.customerId,
          type: 'payment',
          direction: 'inbound',
          paymentNumber,
          method: payload.method,
          amountPaise: payload.amountPaise,
          referenceId: payload.referenceId || '',
          externalGatewayRef: payload.externalGatewayRef || '',
          status: resolvedStatus,
          recordedBy: actorId,
          notes: payload.notes || `Payment for ${order.orderNumber}`,
          ...(payload.idempotencyKey && {
            idempotencyKey: payload.idempotencyKey,
          }),
        },
      ],
      sessionOptions(session)
    );

    if (resolvedStatus === 'completed') {
      try {
        await settleCompletedInboundPayment({
          companyId,
          actorId,
          order,
          amountPaise: payload.amountPaise,
          session,
        });
      } catch (error) {
        if (!session) {
          await Payment.deleteOne({ _id: payment._id, companyId }).catch(() => {});
        }
        throw error;
      }
    }

    await AuditLog.create(
      [
        {
          companyId,
          actorId,
          action: 'payment.create',
          resource: 'payments',
          resourceId: payment._id,
          status: 'success',
          ipAddress: context.ipAddress || '',
          userAgent: context.userAgent || '',
          metadata: {
            method: payment.method,
            status: payment.status,
            amountPaise: payment.amountPaise,
          },
        },
      ],
      sessionOptions(session)
    );

    return formatPayment(payment.toObject());
  });
}

function verifyWebhookSignature(rawPayload, signatureHeader) {
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET)
    .update(rawPayload)
    .digest('hex');

  const sigBuffer = Buffer.from(signatureHeader.trim(), 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');
  if (sigBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuffer, expectedBuffer);
}

async function processPaymentWebhook(rawBody, signatureHeader, payload) {
  if (!verifyWebhookSignature(rawBody, signatureHeader)) {
    throw new ApiError(401, 'Invalid webhook signature');
  }

  return runInTransaction(async (session) => {
    const filter = { companyId: payload.companyId };
    if (payload.paymentId) {
      filter._id = payload.paymentId;
    } else if (payload.externalGatewayRef) {
      filter.externalGatewayRef = payload.externalGatewayRef;
    } else {
      throw new ApiError(
        400,
        'paymentId or externalGatewayRef is required in webhook payload'
      );
    }

    // Atomically transition from pending to eventStatus to guarantee webhook idempotency under concurrency
    const claimedPayment = await Payment.findOneAndUpdate(
      { ...filter, status: 'pending' },
      {
        $set: {
          status: payload.eventStatus,
          ...(payload.gatewayTransactionId && {
            referenceId: payload.gatewayTransactionId,
          }),
        },
      },
      { new: true, ...sessionOptions(session) }
    );

    if (!claimedPayment) {
      const existing = await Payment.findOne(
        filter,
        null,
        sessionOptions(session)
      );
      if (!existing) {
        throw new ApiError(404, 'Pending payment not found');
      }
      return formatPayment(existing.toObject());
    }

    if (payload.eventStatus === 'completed' && claimedPayment.orderId) {
      const order = await Order.findOne(
        { _id: claimedPayment.orderId, companyId: claimedPayment.companyId },
        null,
        sessionOptions(session)
      );
      if (order && order.status !== 'cancelled') {
        await settleCompletedInboundPayment({
          companyId: claimedPayment.companyId.toString(),
          actorId: claimedPayment.recordedBy,
          order,
          amountPaise: claimedPayment.amountPaise,
          session,
        });
      }
    }

    await AuditLog.create(
      [
        {
          companyId: claimedPayment.companyId,
          actorId: claimedPayment.recordedBy,
          action: 'payment.webhook',
          resource: 'payments',
          resourceId: claimedPayment._id,
          status: 'success',
          metadata: { eventStatus: payload.eventStatus },
        },
      ],
      sessionOptions(session)
    );

    return formatPayment(claimedPayment.toObject());
  });
}

module.exports = {
  listPayments,
  getPaymentById,
  createPayment,
  processPaymentWebhook,
  verifyWebhookSignature,
  settleCompletedInboundPayment,
  formatPayment,
};
