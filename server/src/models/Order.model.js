const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const orderItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productName: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true, uppercase: true },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: integerPaiseValidator('quantity'),
    },
    unitPricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('unitPricePaise'),
    },
    discountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('discountPaise'),
    },
    taxRateBps: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('taxRateBps'),
    },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('lineTotalPaise'),
    },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
    },
    warehouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
    },
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    channel: {
      type: String,
      enum: ['pos', 'direct', 'ecommerce', 'wholesale'],
      default: 'pos',
    },
    orderDate: {
      type: Date,
      default: Date.now,
    },
    items: {
      type: [orderItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must contain at least one item',
      },
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('subtotalPaise'),
    },
    discountTotalPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('discountTotalPaise'),
    },
    taxTotalPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('taxTotalPaise'),
    },
    grandTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('grandTotalPaise'),
    },
    paidAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('paidAmountPaise'),
    },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'partial', 'paid', 'refunded'],
      default: 'unpaid',
    },
    status: {
      type: String,
      enum: [
        'draft',
        'pending_payment',
        'paid',
        'partially_paid',
        'confirmed',
        'processing',
        'completed',
        'cancelled',
      ],
      default: 'draft',
    },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      default: null,
    },
    stockDeducted: {
      type: Boolean,
      default: false,
    },
    idempotencyKey: {
      type: String,
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelReason: {
      type: String,
      trim: true,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    utmSource: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    utmMedium: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    utmCampaign: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    utmContent: {
      type: String,
      trim: true,
      default: '',
    },
    isTest: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

orderSchema.index({ companyId: 1, orderNumber: 1 }, { unique: true });
orderSchema.index({ companyId: 1, status: 1, orderDate: -1 });
orderSchema.index({ companyId: 1, utmCampaign: 1, orderDate: -1 });
orderSchema.index(
  { companyId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idempotencyKey: { $type: 'string', $gt: '' },
    },
  }
);

module.exports = mongoose.model('Order', orderSchema);
