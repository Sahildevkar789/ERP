const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const PAYMENT_METHODS = [
  'cash',
  'upi',
  'card',
  'bank_transfer',
  'cheque',
  'gateway',
  'other',
];

const saleItemInputSchema = z.object({
  productId: z.string().regex(objectIdRegex, 'Invalid productId'),
  quantity: z.number().int().min(1),
  discountPaise: z.number().int().min(0).optional().default(0),
});

const createOrderSchema = {
  body: z.object({
    customerId: z.string().regex(objectIdRegex, 'Invalid customerId').optional(),
    warehouseId: z.string().regex(objectIdRegex, 'Invalid warehouseId'),
    channel: z
      .enum(['pos', 'direct', 'ecommerce', 'wholesale'])
      .optional()
      .default('direct'),
    discountTotalPaise: z.number().int().min(0).optional().default(0),
    paymentMethod: z.enum(PAYMENT_METHODS).optional().default('cash'),
    paidAmountPaise: z.number().int().min(0).optional().default(0),
    paymentReference: z.string().trim().max(120).optional().default(''),
    paymentVerified: z.boolean().optional().default(true),
    idempotencyKey: z.string().trim().max(120).optional(),
    utmSource: z.string().trim().max(80).optional().default(''),
    utmMedium: z.string().trim().max(80).optional().default(''),
    utmCampaign: z.string().trim().max(100).optional().default(''),
    utmContent: z.string().trim().max(120).optional().default(''),
    isTest: z.boolean().optional().default(false),
    notes: z.string().trim().max(500).optional().default(''),
    items: z.array(saleItemInputSchema).min(1),
  }),
};

const posCheckoutSchema = {
  body: z.object({
    customerId: z.string().regex(objectIdRegex, 'Invalid customerId').optional(),
    warehouseId: z.string().regex(objectIdRegex, 'Invalid warehouseId'),
    discountTotalPaise: z.number().int().min(0).optional().default(0),
    paymentMethod: z.enum(PAYMENT_METHODS).default('cash'),
    paidAmountPaise: z.number().int().min(0).optional(),
    paymentReference: z.string().trim().max(120).optional().default(''),
    paymentVerified: z.boolean().optional().default(true),
    idempotencyKey: z.string().trim().max(120).optional(),
    utmSource: z.string().trim().max(80).optional().default(''),
    utmMedium: z.string().trim().max(80).optional().default(''),
    utmCampaign: z.string().trim().max(100).optional().default(''),
    utmContent: z.string().trim().max(120).optional().default(''),
    isTest: z.boolean().optional().default(false),
    notes: z.string().trim().max(500).optional().default(''),
    items: z.array(saleItemInputSchema).min(1),
  }),
};

const orderIdParamSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid order ID'),
  }),
};

const cancelOrderSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid order ID'),
  }),
  body: z
    .object({
      reason: z.string().trim().max(300).optional().default('Cancelled by user'),
    })
    .optional()
    .default({ reason: 'Cancelled by user' }),
};

module.exports = {
  createOrderSchema,
  posCheckoutSchema,
  orderIdParamSchema,
  cancelOrderSchema,
  PAYMENT_METHODS,
};
