const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createRazorpayOrderSchema = {
  body: z.object({
    warehouseId: z.string().regex(objectIdRegex, 'Invalid warehouseId').optional(),
    customerId: z.string().regex(objectIdRegex, 'Invalid customerId').optional(),
    customer: z
      .object({
        name: z.string().trim().min(2).max(120),
        email: z.string().trim().email().optional().or(z.literal('')),
        phone: z.string().trim().min(7).max(20),
        address: z
          .object({
            line1: z.string().trim().min(2).max(200),
            line2: z.string().trim().max(200).optional().default(''),
            city: z.string().trim().min(2).max(100),
            state: z.string().trim().min(2).max(100),
            postalCode: z.string().trim().min(3).max(20),
            country: z.string().trim().max(60).optional().default('India'),
          })
          .optional(),
      })
      .optional(),
    discountTotalPaise: z.number().int().min(0).optional().default(0),
    idempotencyKey: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(500).optional().default(''),
    items: z
      .array(
        z.object({
          productId: z.string().regex(objectIdRegex, 'Invalid productId'),
          quantity: z.number().int().min(1),
          discountPaise: z.number().int().min(0).optional().default(0),
        })
      )
      .min(1, 'Cart must contain at least one item'),
  }),
};

const verifyRazorpayPaymentSchema = {
  body: z.object({
    razorpay_order_id: z.string().trim().min(4),
    razorpay_payment_id: z.string().trim().min(4),
    razorpay_signature: z.string().trim().min(10),
    amountPaise: z.number().int().positive().optional(),
  }),
};

const razorpayFailureSchema = {
  body: z.object({
    razorpay_order_id: z.string().trim().min(4),
    razorpay_payment_id: z.string().trim().optional().default(''),
    reason: z.string().trim().max(300).optional().default('Payment failed at gateway'),
    errorCode: z.string().trim().max(80).optional().default('GATEWAY_ERROR'),
  }),
};

module.exports = {
  createRazorpayOrderSchema,
  verifyRazorpayPaymentSchema,
  razorpayFailureSchema,
};
