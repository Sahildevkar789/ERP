const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const purchaseController = require('./purchase.controller');
const {
  createPurchaseSchema,
  updatePurchaseSchema,
  purchaseIdParamSchema,
  receivePurchaseSchema,
  cancelPurchaseSchema,
} = require('./purchase.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('purchases', 'read'), purchaseController.list);

router.post(
  '/',
  csrfProtection,
  authorize('purchases', 'create'),
  validate(createPurchaseSchema),
  purchaseController.create
);

router.get(
  '/:id',
  authorize('purchases', 'read'),
  validate(purchaseIdParamSchema),
  purchaseController.getById
);

router.patch(
  '/:id',
  csrfProtection,
  authorize('purchases', 'update'),
  validate(updatePurchaseSchema),
  purchaseController.update
);

router.post(
  '/:id/approve',
  csrfProtection,
  authorize('purchases', 'approve'),
  validate(purchaseIdParamSchema),
  purchaseController.approve
);

router.post(
  '/:id/receive',
  csrfProtection,
  authorize('goods_receipts', 'create'),
  validate(receivePurchaseSchema),
  purchaseController.receive
);

router.post(
  '/:id/cancel',
  csrfProtection,
  authorize('purchases', 'deactivate'),
  validate(cancelPurchaseSchema),
  purchaseController.cancel
);

module.exports = router;
