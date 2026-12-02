const mongoose = require('mongoose');

const assistantDocumentSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },
    originalFilename: {
      type: String,
      required: true,
      trim: true,
    },
    storageFilename: {
      type: String,
      required: true,
      trim: true,
    },
    storagePath: {
      type: String,
      required: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    fileExt: {
      type: String,
      required: true,
      enum: ['.pdf', '.docx', '.txt', '.csv'],
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    chunkCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['processing', 'indexed', 'failed'],
      default: 'processing',
    },
    embeddingModel: {
      type: String,
      trim: true,
      default: '',
    },
    errorMessage: {
      type: String,
      trim: true,
      default: '',
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    lastIndexedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

assistantDocumentSchema.index({ companyId: 1, createdAt: -1 });
assistantDocumentSchema.index({ companyId: 1, status: 1 });

module.exports = mongoose.model('AssistantDocument', assistantDocumentSchema);
