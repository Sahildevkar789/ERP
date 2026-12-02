const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const razorpayController = require('./razorpay.controller');
const {
  createRazorpayOrderSchema,
  verifyRazorpayPaymentSchema,
  razorpayFailureSchema,
} = require('./razorpay.validator');

const router = express.Router();

// Controlled public demo catalog (reads ONLY isolated demo-retailflow-store items)
router.get('/demo-catalog', razorpayController.getDemoCatalog);

// Razorpay server webhook authenticated via raw-body HMAC x-razorpay-signature
router.post('/webhook', razorpayController.webhook);

router.use(authenticate);

router.get(
  '/payments',
  authorize('payments', 'read'),
  razorpayController.listPayments
);

router.post(
  '/create-order',
  csrfProtection,
  authorize('orders', 'create'),
  authorize('payments', 'create'),
  validate(createRazorpayOrderSchema),
  razorpayController.createOrder
);

router.post(
  '/verify-payment',
  csrfProtection,
  authorize('payments', 'create'),
  validate(verifyRazorpayPaymentSchema),
  razorpayController.verifyPayment
);

router.post(
  '/payment-failed',
  csrfProtection,
  authorize('payments', 'create'),
  validate(razorpayFailureSchema),
  razorpayController.recordFailure
);

module.exports = router;
