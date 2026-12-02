const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const inventoryController = require('./inventory.controller');
const {
  stockAdjustmentSchema,
  stockTransferSchema,
} = require('./inventory.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('inventory', 'read'), inventoryController.list);
router.get(
  '/low-stock',
  authorize('inventory', 'read'),
  inventoryController.lowStock
);
router.get(
  '/movements',
  authorize('stock_movements', 'read'),
  inventoryController.movements
);

router.post(
  '/adjustments',
  csrfProtection,
  authorize('inventory', 'update'),
  authorize('stock_movements', 'create'),
  validate(stockAdjustmentSchema),
  inventoryController.createAdjustment
);

router.post(
  '/transfers',
  csrfProtection,
  authorize('inventory', 'update'),
  authorize('stock_movements', 'create'),
  validate(stockTransferSchema),
  inventoryController.createTransfer
);

module.exports = router;
