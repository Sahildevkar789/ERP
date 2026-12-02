const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const invoiceItemSchema = new mongoose.Schema(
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

const invoiceSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
    },
    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    issueDate: {
      type: Date,
      default: Date.now,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    customerSnapshot: {
      name: { type: String, required: true },
      email: { type: String, default: '' },
      phone: { type: String, default: '' },
      gstin: { type: String, default: '' },
      address: { type: String, default: '' },
    },
    companySnapshot: {
      name: { type: String, default: '' },
      email: { type: String, default: '' },
      phone: { type: String, default: '' },
      gstin: { type: String, default: '' },
      address: { type: String, default: '' },
      currency: { type: String, default: 'INR' },
    },
    items: {
      type: [invoiceItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Invoice must contain at least one item',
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
    amountPaidPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('amountPaidPaise'),
    },
    balanceDuePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('balanceDuePaise'),
    },
    status: {
      type: String,
      enum: ['draft', 'issued', 'partially_paid', 'paid', 'overdue', 'void'],
      default: 'draft',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

invoiceSchema.index({ companyId: 1, invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ companyId: 1, orderId: 1 });
invoiceSchema.index({ companyId: 1, status: 1, issueDate: -1 });

module.exports = mongoose.model('Invoice', invoiceSchema);
