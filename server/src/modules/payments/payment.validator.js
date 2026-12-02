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

const createPaymentSchema = {
  body: z.object({
    orderId: z.string().regex(objectIdRegex, 'Invalid orderId'),
    amountPaise: z.number().int().positive('amountPaise must be > 0'),
    method: z.enum(PAYMENT_METHODS),
    type: z.enum(['payment', 'refund']).optional().default('payment'),
    parentPaymentId: z
      .string()
      .regex(objectIdRegex, 'Invalid parentPaymentId')
      .optional(),
    status: z.enum(['pending', 'completed', 'failed']).optional(),
    referenceId: z.string().trim().max(120).optional().default(''),
    externalGatewayRef: z.string().trim().max(120).optional().default(''),
    idempotencyKey: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(500).optional().default(''),
  }),
};

const paymentIdParamSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid payment ID'),
  }),
};

const webhookPayloadSchema = {
  body: z.object({
    companyId: z.string().regex(objectIdRegex, 'Invalid companyId'),
    paymentId: z.string().regex(objectIdRegex).optional(),
    externalGatewayRef: z.string().trim().min(1).optional(),
    eventStatus: z.enum(['completed', 'failed']),
    gatewayTransactionId: z.string().trim().optional(),
  }),
};

module.exports = {
  createPaymentSchema,
  paymentIdParamSchema,
  webhookPayloadSchema,
};
