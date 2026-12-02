const mongoose = require('mongoose');

const sourceCitationSchema = new mongoose.Schema(
  {
    sourceType: {
      type: String,
      enum: ['document', 'erp_tool', 'faq', 'documentation'],
      required: true,
    },
    title: { type: String, required: true, trim: true },
    documentId: { type: String, default: '' },
    reference: { type: String, default: '' },
    excerpt: { type: String, default: '' },
    score: { type: Number, default: null },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
      maxlength: 12000,
    },
    sources: {
      type: [sourceCitationSchema],
      default: [],
    },
    toolsUsed: {
      type: [String],
      default: [],
    },
    modelProvider: {
      type: String,
      default: '',
    },
    reportingPeriod: {
      type: String,
      default: '',
    },
    currency: {
      type: String,
      default: 'INR',
    },
    dataLimitations: {
      type: [String],
      default: [],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const assistantConversationSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
      default: 'New RetailFlow Chat',
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
    tokenEstimate: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

assistantConversationSchema.index({ companyId: 1, userId: 1, lastMessageAt: -1 });

module.exports = mongoose.model('AssistantConversation', assistantConversationSchema);
