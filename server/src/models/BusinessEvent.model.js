const mongoose = require('mongoose');

const SEASON_TAGS = [
  'summer',
  'monsoon',
  'winter',
  'festive',
  'diwali',
  'holi',
  'eid',
  'christmas',
  'new_year',
  'regional',
  'other',
];

const businessEventSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Event name is required'],
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    eventType: {
      type: String,
      enum: ['season', 'festival', 'sale_event', 'regional_holiday', 'custom'],
      default: 'festival',
    },
    seasonTag: {
      type: String,
      enum: SEASON_TAGS,
      default: 'festive',
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    isRecurringAnnual: {
      type: Boolean,
      default: true,
    },
    expectedLiftPercent: {
      type: Number,
      default: 0,
      min: -90,
      max: 500,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 400,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

businessEventSchema.index({ companyId: 1, startDate: 1, endDate: 1 });
businessEventSchema.index({ companyId: 1, seasonTag: 1, isActive: 1 });

const BusinessEvent = mongoose.model('BusinessEvent', businessEventSchema);
BusinessEvent.SEASON_TAGS = SEASON_TAGS;

module.exports = BusinessEvent;
