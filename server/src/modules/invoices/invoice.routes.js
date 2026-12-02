const express = require('express');
const { z } = require('zod');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const invoiceController = require('./invoice.controller');

const router = express.Router();

const invoiceIdParamSchema = {
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid invoice ID'),
  }),
};

router.use(authenticate);

router.get('/', authorize('invoices', 'read'), invoiceController.list);

router.get(
  '/:id',
  authorize('invoices', 'read'),
  validate(invoiceIdParamSchema),
  invoiceController.getById
);

router.post(
  '/:id/generate-pdf',
  csrfProtection,
  authorize('invoices', 'read'),
  validate(invoiceIdParamSchema),
  invoiceController.generatePdf
);

module.exports = router;
