const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const paymentSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      default: null,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      default: null,
    },
    purchaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Purchase',
      default: null,
    },
    supplierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      default: null,
    },
    type: {
      type: String,
      enum: ['payment', 'refund'],
      default: 'payment',
    },
    parentPaymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    direction: {
      type: String,
      required: true,
      enum: ['inbound', 'outbound'],
      default: 'inbound',
    },
    paymentNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    method: {
      type: String,
      required: true,
      enum: ['cash', 'card', 'upi', 'bank_transfer', 'cheque', 'gateway', 'other'],
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: integerPaiseValidator('amountPaise'),
    },
    referenceId: {
      type: String,
      trim: true,
      default: '',
    },
    externalGatewayRef: {
      type: String,
      trim: true,
      default: '',
    },
    gatewayName: {
      type: String,
      trim: true,
      default: '',
    },
    gatewayEnvironment: {
      type: String,
      enum: ['', 'test', 'live'],
      default: '',
    },
    razorpayOrderId: {
      type: String,
      trim: true,
      default: '',
    },
    razorpayPaymentId: {
      type: String,
      trim: true,
      default: '',
    },
    gatewayMethodDetail: {
      type: String,
      trim: true,
      default: '',
    },
    signatureVerified: {
      type: Boolean,
      default: false,
    },
    processedWebhookEventIds: {
      type: [String],
      default: [],
    },
    idempotencyKey: {
      type: String,
      trim: true,
    },
    paidAt: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed', 'reversed'],
      default: 'completed',
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

paymentSchema.index({ companyId: 1, paymentNumber: 1 }, { unique: true });
paymentSchema.index({ companyId: 1, status: 1, paidAt: -1 });
paymentSchema.index(
  { companyId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idempotencyKey: { $type: 'string', $gt: '' },
    },
  }
);
paymentSchema.index(
  { companyId: 1, razorpayOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      razorpayOrderId: { $type: 'string', $gt: '' },
    },
  }
);
paymentSchema.index(
  { companyId: 1, razorpayPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      razorpayPaymentId: { $type: 'string', $gt: '' },
    },
  }
);
paymentSchema.index({ razorpayOrderId: 1 });

module.exports = mongoose.model('Payment', paymentSchema);
