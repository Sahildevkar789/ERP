const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const warehouseController = require('./warehouse.controller');
const {
  createWarehouseSchema,
  updateWarehouseSchema,
} = require('./warehouse.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('warehouses', 'read'), warehouseController.list);

router.post(
  '/',
  csrfProtection,
  authorize('warehouses', 'create'),
  validate(createWarehouseSchema),
  warehouseController.create
);

router.patch(
  '/:id',
  csrfProtection,
  authorize('warehouses', 'update'),
  validate(updateWarehouseSchema),
  warehouseController.update
);

module.exports = router;
