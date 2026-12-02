const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const {
  uploadExpenseAttachment,
  validateAttachmentMagicBytes,
} = require('../../middleware/upload');
const expenseController = require('./expense.controller');
const {
  createExpenseSchema,
  updateExpenseSchema,
} = require('./expense.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('expenses', 'read'), expenseController.list);
router.get('/export', authorize('expenses', 'export'), expenseController.exportCsv);
router.post(
  '/upload-attachment',
  csrfProtection,
  authorize('expenses', 'create'),
  uploadExpenseAttachment.single('attachment'),
  validateAttachmentMagicBytes,
  expenseController.uploadAttachment
);

router.post(
  '/',
  csrfProtection,
  authorize('expenses', 'create'),
  validate(createExpenseSchema),
  expenseController.create
);

router.patch(
  '/:id',
  csrfProtection,
  authorize('expenses', 'update'),
  validate(updateExpenseSchema),
  expenseController.update
);

module.exports = router;
