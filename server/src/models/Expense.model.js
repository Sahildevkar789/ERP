const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const expenseSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    expenseNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    category: {
      type: String,
      required: true,
      enum: [
        'rent',
        'utilities',
        'salaries',
        'logistics',
        'marketing',
        'maintenance',
        'supplies',
        'taxes',
        'other',
      ],
    },
    title: {
      type: String,
      required: [true, 'Expense title is required'],
      trim: true,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: integerPaiseValidator('amountPaise'),
    },
    expenseDate: {
      type: Date,
      default: Date.now,
    },
    paymentMethod: {
      type: String,
      enum: ['cash', 'card', 'upi', 'bank_transfer', 'cheque'],
      default: 'bank_transfer',
    },
    vendorName: {
      type: String,
      trim: true,
      default: '',
    },
    attachmentUrl: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'paid', 'rejected', 'inactive'],
      default: 'approved',
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

expenseSchema.index({ companyId: 1, expenseNumber: 1 }, { unique: true });
expenseSchema.index({ companyId: 1, category: 1, expenseDate: -1 });

module.exports = mongoose.model('Expense', expenseSchema);
