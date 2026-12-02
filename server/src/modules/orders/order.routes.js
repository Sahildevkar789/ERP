const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const orderController = require('./order.controller');
const {
  createOrderSchema,
  orderIdParamSchema,
  cancelOrderSchema,
} = require('./order.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('orders', 'read'), orderController.list);

router.post(
  '/',
  csrfProtection,
  authorize('orders', 'create'),
  validate(createOrderSchema),
  orderController.create
);

router.get(
  '/:id',
  authorize('orders', 'read'),
  validate(orderIdParamSchema),
  orderController.getById
);

router.post(
  '/:id/cancel',
  csrfProtection,
  authorize('orders', 'update'),
  validate(cancelOrderSchema),
  orderController.cancel
);

module.exports = router;
