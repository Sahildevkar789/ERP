const mongoose = require('mongoose');
const { ROLE_NAMES } = require('../constants/rbac');

const roleSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      enum: ROLE_NAMES,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    permissionCodes: {
      type: [String],
      default: [],
    },
    permissions: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Permission',
      },
    ],
    isSystem: {
      type: Boolean,
      default: true,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  { timestamps: true }
);

roleSchema.index({ companyId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Role', roleSchema);
