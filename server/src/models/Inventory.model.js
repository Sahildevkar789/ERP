const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const inventorySchema = new mongoose.Schema(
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
    quantityOnHand: {
      type: Number,
      required: true,
      default: 0,
      validate: integerPaiseValidator('quantityOnHand'),
    },
    reservedQuantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: integerPaiseValidator('reservedQuantity'),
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
    lastRestockedAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

inventorySchema.virtual('availableQuantity').get(function getAvailable() {
  return (this.quantityOnHand || 0) - (this.reservedQuantity || 0);
});

inventorySchema.index(
  { companyId: 1, productId: 1, warehouseId: 1 },
  { unique: true }
);

module.exports = mongoose.model('Inventory', inventorySchema);
