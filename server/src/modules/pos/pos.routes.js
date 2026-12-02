const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const orderController = require('../orders/order.controller');
const { posCheckoutSchema } = require('../orders/order.validator');

const router = express.Router();

router.use(authenticate);

router.get('/products', authorize('products', 'read'), orderController.posProducts);

router.post(
  '/checkout',
  csrfProtection,
  authorize('orders', 'create'),
  validate(posCheckoutSchema),
  orderController.posCheckout
);

module.exports = router;
