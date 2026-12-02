const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const EXPENSE_CATEGORIES = [
  'rent',
  'utilities',
  'salaries',
  'logistics',
  'marketing',
  'maintenance',
  'supplies',
  'taxes',
  'other',
];

const createExpenseSchema = {
  body: z.object({
    title: z.string().trim().min(2).max(160),
    category: z.enum(EXPENSE_CATEGORIES),
    amountPaise: z.number().int().positive('amountPaise must be > 0'),
    expenseDate: z.string().optional(),
    paymentMethod: z
      .enum(['cash', 'card', 'upi', 'bank_transfer', 'cheque'])
      .optional()
      .default('bank_transfer'),
    vendorName: z.string().trim().max(140).optional().default(''),
    description: z.string().trim().max(500).optional().default(''),
    attachmentUrl: z.string().trim().max(500).optional().default(''),
    status: z
      .enum(['pending', 'approved', 'paid', 'rejected', 'inactive'])
      .optional()
      .default('approved'),
  }),
};

const updateExpenseSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid expense ID'),
  }),
  body: z.object({
    title: z.string().trim().min(2).max(160).optional(),
    category: z.enum(EXPENSE_CATEGORIES).optional(),
    amountPaise: z.number().int().positive().optional(),
    expenseDate: z.string().optional(),
    paymentMethod: z
      .enum(['cash', 'card', 'upi', 'bank_transfer', 'cheque'])
      .optional(),
    vendorName: z.string().trim().max(140).optional(),
    description: z.string().trim().max(500).optional(),
    attachmentUrl: z.string().trim().max(500).optional(),
    status: z
      .enum(['pending', 'approved', 'paid', 'rejected', 'inactive'])
      .optional(),
  }),
};

module.exports = {
  createExpenseSchema,
  updateExpenseSchema,
  EXPENSE_CATEGORIES,
};
