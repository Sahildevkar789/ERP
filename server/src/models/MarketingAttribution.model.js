const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const marketingAttributionSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MarketingCampaign',
      required: true,
      index: true,
    },
    recordType: {
      type: String,
      enum: ['manual_metric', 'utm_order'],
      required: true,
    },
    periodStart: {
      type: Date,
      default: Date.now,
    },
    periodEnd: {
      type: Date,
      default: Date.now,
    },
    // Manual channel performance fields
    impressions: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('impressions'),
    },
    clicks: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('clicks'),
    },
    websiteVisitors: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('websiteVisitors'),
    },
    leads: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('leads'),
    },
    ordersCount: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('ordersCount'),
    },
    attributedRevenuePaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('attributedRevenuePaise'),
    },
    spendPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerPaiseValidator('spendPaise'),
    },
    // Linked order attribution (no duplicate order amounts stored unless explicit manual metric)
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    utmSource: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    utmMedium: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    utmCampaign: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    attributionModel: {
      type: String,
      enum: ['last_touch_utm', 'manual_entry'],
      default: 'manual_entry',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 400,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

marketingAttributionSchema.index({ companyId: 1, campaignId: 1, periodStart: -1 });
marketingAttributionSchema.index(
  { companyId: 1, orderId: 1 },
  {
    unique: true,
    partialFilterExpression: { orderId: { $type: 'objectId' } },
  }
);

module.exports = mongoose.model('MarketingAttribution', marketingAttributionSchema);
