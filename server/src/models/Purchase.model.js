const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const purchaseItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productName: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true, uppercase: true },
    orderedQty: {
      type: Number,
      required: true,
      min: 1,
      validate: integerPaiseValidator('orderedQty'),
    },
    receivedQty: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('receivedQty'),
    },
    unitCostPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('unitCostPaise'),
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

const purchaseSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    supplierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
    },
    warehouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
    },
    poNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    orderDate: {
      type: Date,
      default: Date.now,
    },
    expectedDeliveryDate: {
      type: Date,
      default: null,
    },
    items: {
      type: [purchaseItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Purchase order must contain at least one item',
      },
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('subtotalPaise'),
    },
    taxTotalPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('taxTotalPaise'),
    },
    discountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('discountPaise'),
    },
    grandTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('grandTotalPaise'),
    },
    status: {
      type: String,
      enum: [
        'draft',
        'pending_approval',
        'approved',
        'ordered',
        'partially_received',
        'received',
        'cancelled',
      ],
      default: 'draft',
    },
    supplierBillNumber: {
      type: String,
      trim: true,
      default: '',
    },
    supplierBillDate: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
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
  },
  { timestamps: true }
);

purchaseSchema.index({ companyId: 1, poNumber: 1 }, { unique: true });
purchaseSchema.index({ companyId: 1, status: 1, orderDate: -1 });

module.exports = mongoose.model('Purchase', purchaseSchema);
