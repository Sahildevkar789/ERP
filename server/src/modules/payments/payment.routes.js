const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const paymentController = require('./payment.controller');
const {
  createPaymentSchema,
  paymentIdParamSchema,
  webhookPayloadSchema,
} = require('./payment.validator');

const router = express.Router();

// Gateway webhook verified by HMAC signature
router.post(
  '/webhook',
  validate(webhookPayloadSchema),
  paymentController.webhook
);

router.use(authenticate);

router.get('/', authorize('payments', 'read'), paymentController.list);

router.post(
  '/',
  csrfProtection,
  authorize('payments', 'create'),
  validate(createPaymentSchema),
  paymentController.create
);

router.get(
  '/:id',
  authorize('payments', 'read'),
  validate(paymentIdParamSchema),
  paymentController.getById
);

module.exports = router;
