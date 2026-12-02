const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const customerSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true,
      maxlength: 140,
    },
    customerCode: {
      type: String,
      required: [true, 'Customer code is required'],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    type: {
      type: String,
      enum: ['walk_in', 'retail', 'wholesale', 'ecommerce'],
      default: 'retail',
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: '',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    address: {
      line1: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
      state: { type: String, trim: true, default: '' },
      postalCode: { type: String, trim: true, default: '' },
      country: { type: String, trim: true, default: 'India' },
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    creditLimitPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: integerPaiseValidator('creditLimitPaise'),
    },
    outstandingBalancePaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: integerPaiseValidator('outstandingBalancePaise'),
    },
    totalSpentPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: integerPaiseValidator('totalSpentPaise'),
    },
    orderCount: {
      type: Number,
      min: 0,
      default: 0,
      validate: integerPaiseValidator('orderCount'),
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  { timestamps: true }
);

customerSchema.index({ companyId: 1, customerCode: 1 }, { unique: true });
customerSchema.index({ companyId: 1, status: 1 });

module.exports = mongoose.model('Customer', customerSchema);
