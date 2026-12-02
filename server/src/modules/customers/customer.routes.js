const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const customerController = require('./customer.controller');
const {
  createCustomerSchema,
  updateCustomerSchema,
  customerIdParamSchema,
} = require('./customer.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('customers', 'read'), customerController.list);

router.post(
  '/',
  csrfProtection,
  authorize('customers', 'create'),
  validate(createCustomerSchema),
  customerController.create
);

router.get(
  '/:id',
  authorize('customers', 'read'),
  validate(customerIdParamSchema),
  customerController.getById
);

router.patch(
  '/:id',
  csrfProtection,
  authorize('customers', 'update'),
  validate(updateCustomerSchema),
  customerController.update
);

module.exports = router;
