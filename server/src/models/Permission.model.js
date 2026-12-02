const mongoose = require('mongoose');
const { ACTIONS, RESOURCES } = require('../constants/rbac');

const permissionSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    resource: {
      type: String,
      required: true,
      enum: RESOURCES,
    },
    action: {
      type: String,
      required: true,
      enum: ACTIONS,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

permissionSchema.index({ resource: 1, action: 1 }, { unique: true });

module.exports = mongoose.model('Permission', permissionSchema);
