const mongoose = require('mongoose');
const { integerPaiseValidator } = require('../utils/schemaValidators');

const MARKETING_CHANNELS = [
  'Instagram',
  'Facebook',
  'Google Ads',
  'Email',
  'WhatsApp',
  'Organic Search',
  'Referral',
  'Other',
];

const CAMPAIGN_STATUSES = [
  'draft',
  'scheduled',
  'active',
  'paused',
  'completed',
  'cancelled',
];

const marketingCampaignSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Campaign name is required'],
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    objective: {
      type: String,
      required: [true, 'Campaign objective is required'],
      trim: true,
      maxlength: 200,
    },
    channel: {
      type: String,
      enum: MARKETING_CHANNELS,
      required: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    budgetPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPaiseValidator('budgetPaise'),
    },
    targetAudience: {
      type: String,
      trim: true,
      default: '',
      maxlength: 300,
    },
    promotionDetails: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    utmCampaign: {
      type: String,
      required: [true, 'UTM campaign identifier is required'],
      trim: true,
      lowercase: true,
      maxlength: 100,
    },
    status: {
      type: String,
      enum: CAMPAIGN_STATUSES,
      default: 'draft',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

marketingCampaignSchema.index({ companyId: 1, utmCampaign: 1 }, { unique: true });
marketingCampaignSchema.index({ companyId: 1, status: 1, startDate: -1 });
marketingCampaignSchema.index({ companyId: 1, channel: 1 });

const MarketingCampaign = mongoose.model('MarketingCampaign', marketingCampaignSchema);
MarketingCampaign.MARKETING_CHANNELS = MARKETING_CHANNELS;
MarketingCampaign.CAMPAIGN_STATUSES = CAMPAIGN_STATUSES;

module.exports = MarketingCampaign;
