const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const supplierController = require('./supplier.controller');
const {
  createSupplierSchema,
  updateSupplierSchema,
  supplierIdParamSchema,
} = require('./supplier.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('suppliers', 'read'), supplierController.list);

router.post(
  '/',
  csrfProtection,
  authorize('suppliers', 'create'),
  validate(createSupplierSchema),
  supplierController.create
);

router.patch(
  '/:id',
  csrfProtection,
  authorize('suppliers', 'update'),
  validate(updateSupplierSchema),
  supplierController.update
);

router.delete(
  '/:id',
  csrfProtection,
  authorize('suppliers', 'deactivate'),
  validate(supplierIdParamSchema),
  supplierController.remove
);

module.exports = router;
