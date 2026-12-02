const mongoose = require('mongoose');

const supplierSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Supplier name is required'],
      trim: true,
      maxlength: 140,
    },
    code: {
      type: String,
      required: [true, 'Supplier code is required'],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    contactPerson: {
      type: String,
      trim: true,
      default: '',
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: '',
    },
    phone: {
      type: String,
      required: [true, 'Supplier phone is required'],
      trim: true,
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
    paymentTermsDays: {
      type: Number,
      min: 0,
      default: 30,
      validate: {
        validator: Number.isInteger,
        message: 'paymentTermsDays must be an integer',
      },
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

supplierSchema.index({ companyId: 1, code: 1 }, { unique: true });
supplierSchema.index({ companyId: 1, status: 1 });

module.exports = mongoose.model('Supplier', supplierSchema);
