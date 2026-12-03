const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const { uploadCsvMemory } = require('../../middleware/upload');
const orderController = require('./order.controller');
const {
  createOrderSchema,
  orderIdParamSchema,
  cancelOrderSchema,
} = require('./order.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('orders', 'read'), orderController.list);
router.get(
  '/import-template',
  authorize('orders', 'read'),
  orderController.downloadImportTemplate
);
router.post(
  '/import-history',
  csrfProtection,
  authorize('orders', 'create'),
  uploadCsvMemory.single('file'),
  orderController.importHistoryCsv
);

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
