const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const productSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
    },
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      maxlength: 160,
    },
    sku: {
      type: String,
      required: [true, 'SKU is required'],
      trim: true,
      uppercase: true,
      maxlength: 64,
    },
    barcode: {
      type: String,
      trim: true,
    },
    brand: {
      type: String,
      trim: true,
      default: '',
      maxlength: 100,
    },
    imageUrl: {
      type: String,
      trim: true,
      default: '',
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    unit: {
      type: String,
      enum: ['pcs', 'kg', 'g', 'l', 'ml', 'box', 'pack', 'dozen'],
      default: 'pcs',
    },
    costPricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('costPricePaise'),
    },
    sellingPricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('sellingPricePaise'),
    },
    mrpPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: integerPaiseValidator('mrpPaise'),
    },
    taxRateBps: {
      type: Number,
      min: 0,
      max: 10000,
      default: 0,
      validate: integerPaiseValidator('taxRateBps'),
    },
    minimumStockLevel: {
      type: Number,
      min: 0,
      default: 5,
      validate: integerPaiseValidator('minimumStockLevel'),
    },
    reorderLevel: {
      type: Number,
      min: 0,
      default: 10,
      validate: integerPaiseValidator('reorderLevel'),
    },
    reorderQuantity: {
      type: Number,
      min: 0,
      default: 20,
      validate: integerPaiseValidator('reorderQuantity'),
    },
    trackInventory: {
      type: Boolean,
      default: true,
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'archived'],
      default: 'active',
    },
  },
  { timestamps: true }
);

productSchema.index({ companyId: 1, sku: 1 }, { unique: true });
productSchema.index(
  { companyId: 1, barcode: 1 },
  {
    unique: true,
    partialFilterExpression: { barcode: { $type: 'string', $gt: '' } },
  }
);
productSchema.index({ companyId: 1, categoryId: 1, status: 1 });
productSchema.index({ companyId: 1, name: 1 });

module.exports = mongoose.model('Product', productSchema);
