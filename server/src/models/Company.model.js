const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema(
  {
    line1: { type: String, trim: true, default: '' },
    line2: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    state: { type: String, trim: true, default: '' },
    postalCode: { type: String, trim: true, default: '' },
    country: { type: String, trim: true, default: 'India' },
  },
  { _id: false }
);

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    businessType: {
      type: String,
      required: [true, 'Business type is required'],
      enum: [
        'retail_shop',
        'supermarket',
        'wholesaler',
        'distributor',
        'ecommerce',
        'multi_branch',
        'other',
      ],
      default: 'retail_shop',
    },
    email: {
      type: String,
      required: [true, 'Company email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid company email'],
    },
    phone: {
      type: String,
      required: [true, 'Company phone is required'],
      trim: true,
      minlength: 7,
      maxlength: 20,
    },
    address: {
      type: addressSchema,
      default: () => ({}),
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      match: [
        /^([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})?$/,
        'Invalid GSTIN format',
      ],
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'INR',
      minlength: 3,
      maxlength: 3,
    },
    timezone: {
      type: String,
      trim: true,
      default: 'Asia/Kolkata',
    },
    logoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    settings: {
      allowNegativeInventory: {
        type: Boolean,
        default: false,
      },
      invoicePrefix: {
        type: String,
        trim: true,
        uppercase: true,
        default: 'INV',
      },
      taxEnabled: {
        type: Boolean,
        default: true,
      },
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
      index: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Company', companySchema);
