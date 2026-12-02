const mongoose = require('mongoose');

const forecastRunSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    forecastType: {
      type: String,
      enum: ['sales', 'products', 'seasonal'],
      required: true,
    },
    horizonDays: {
      type: Number,
      default: 30,
      min: 1,
      max: 365,
    },
    modelVersion: {
      type: String,
      trim: true,
      required: true,
    },
    modelUsed: {
      type: String,
      trim: true,
      required: true,
    },
    historyDays: {
      type: Number,
      default: 0,
      min: 0,
    },
    insufficientData: {
      type: Boolean,
      default: true,
    },
    dataSufficiencyWarning: {
      type: String,
      trim: true,
      default: '',
    },
    metricsSummary: {
      maePaise: { type: Number, default: null },
      rmsePaise: { type: Number, default: null },
      wapePercent: { type: Number, default: null },
      mapePercent: { type: Number, default: null },
    },
    fallbackUsed: {
      type: Boolean,
      default: false,
    },
    generatedAt: {
      type: Date,
      default: Date.now,
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

forecastRunSchema.index({ companyId: 1, forecastType: 1, generatedAt: -1 });

module.exports = mongoose.model('ForecastRun', forecastRunSchema);
