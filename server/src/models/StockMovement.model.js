const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const STOCK_MOVEMENT_TYPES = [
  'opening_stock',
  'purchase_receipt',
  'sale',
  'adjustment_in',
  'adjustment_out',
  'transfer_in',
  'transfer_out',
  'sales_return',
  'purchase_return',
  'damaged',
  'correction',
  'return_in',
  'return_out',
];

const stockMovementSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    warehouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
    },
    type: {
      type: String,
      required: true,
      enum: STOCK_MOVEMENT_TYPES,
    },
    quantityDelta: {
      type: Number,
      required: true,
      validate: [
        integerPaiseValidator('quantityDelta'),
        {
          validator: (v) => v !== 0,
          message: 'quantityDelta cannot be zero',
        },
      ],
    },
    balanceBefore: {
      type: Number,
      required: true,
      validate: integerPaiseValidator('balanceBefore'),
    },
    balanceAfter: {
      type: Number,
      required: true,
      validate: integerPaiseValidator('balanceAfter'),
    },
    unitCostPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: integerPaiseValidator('unitCostPaise'),
    },
    referenceType: {
      type: String,
      enum: ['Purchase', 'GoodsReceipt', 'Order', 'Adjustment', 'Transfer'],
      default: 'Adjustment',
    },
    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    reason: {
      type: String,
      trim: true,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    idempotencyKey: {
      type: String,
      trim: true,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: ['committed', 'reversed'],
      default: 'committed',
    },
  },
  { timestamps: true }
);

stockMovementSchema.index({ companyId: 1, productId: 1, createdAt: -1 });
stockMovementSchema.index({ companyId: 1, warehouseId: 1, createdAt: -1 });
stockMovementSchema.index(
  { companyId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idempotencyKey: { $type: 'string', $gt: '' },
    },
  }
);

const StockMovement = mongoose.model('StockMovement', stockMovementSchema);
StockMovement.MOVEMENT_TYPES = STOCK_MOVEMENT_TYPES;

module.exports = StockMovement;
