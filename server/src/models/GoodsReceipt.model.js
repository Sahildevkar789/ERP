const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const goodsReceiptItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productName: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true, uppercase: true },
    receivedQty: {
      type: Number,
      required: true,
      min: 1,
      validate: integerPaiseValidator('receivedQty'),
    },
    acceptedQty: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('acceptedQty'),
    },
    rejectedQty: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('rejectedQty'),
    },
    unitCostPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('unitCostPaise'),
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

const goodsReceiptSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    purchaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Purchase',
      required: true,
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
    grnNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    receivedDate: {
      type: Date,
      default: Date.now,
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
    items: {
      type: [goodsReceiptItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Goods receipt must contain at least one item',
      },
    },
    totalAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('totalAmountPaise'),
    },
    status: {
      type: String,
      enum: ['draft', 'completed', 'cancelled'],
      default: 'completed',
    },
    idempotencyKey: {
      type: String,
      trim: true,
    },
    receivedBy: {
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

goodsReceiptSchema.index({ companyId: 1, grnNumber: 1 }, { unique: true });
goodsReceiptSchema.index({ companyId: 1, purchaseId: 1 });
goodsReceiptSchema.index(
  { companyId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idempotencyKey: { $type: 'string', $gt: '' },
    },
  }
);

module.exports = mongoose.model('GoodsReceipt', goodsReceiptSchema);
