const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const purchaseItemInputSchema = z.object({
  productId: z.string().regex(objectIdRegex, 'Invalid productId'),
  orderedQty: z.number().int().min(1),
  unitCostPaise: z.number().int().min(0).optional(),
  taxRateBps: z.number().int().min(0).max(10000).optional(),
});

const createPurchaseSchema = {
  body: z.object({
    supplierId: z.string().regex(objectIdRegex, 'Invalid supplierId'),
    warehouseId: z.string().regex(objectIdRegex, 'Invalid warehouseId'),
    poNumber: z.string().trim().toUpperCase().max(40).optional(),
    expectedDeliveryDate: z.string().datetime().optional().or(z.literal('')),
    discountPaise: z.number().int().min(0).optional().default(0),
    notes: z.string().trim().max(500).optional().default(''),
    status: z.enum(['draft', 'pending_approval']).optional().default('draft'),
    items: z.array(purchaseItemInputSchema).min(1),
  }),
};

const updatePurchaseSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid purchase ID'),
  }),
  body: z.object({
    supplierId: z.string().regex(objectIdRegex).optional(),
    warehouseId: z.string().regex(objectIdRegex).optional(),
    expectedDeliveryDate: z.string().datetime().nullable().optional().or(z.literal('')),
    discountPaise: z.number().int().min(0).optional(),
    notes: z.string().trim().max(500).optional(),
    status: z.enum(['draft', 'pending_approval']).optional(),
    items: z.array(purchaseItemInputSchema).min(1).optional(),
  }),
};

const purchaseIdParamSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid purchase ID'),
  }),
};

const receivePurchaseSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid purchase ID'),
  }),
  body: z.object({
    supplierBillNumber: z.string().trim().max(80).optional().default(''),
    supplierBillDate: z.string().datetime().optional().or(z.literal('')),
    notes: z.string().trim().max(500).optional().default(''),
    idempotencyKey: z.string().trim().max(120).optional(),
    items: z
      .array(
        z.object({
          productId: z.string().regex(objectIdRegex, 'Invalid productId'),
          receivedQty: z.number().int().min(1),
          acceptedQty: z.number().int().min(0).optional(),
          rejectedQty: z.number().int().min(0).optional().default(0),
        })
      )
      .min(1),
  }),
};

const cancelPurchaseSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid purchase ID'),
  }),
  body: z
    .object({
      reason: z.string().trim().max(300).optional().default('Cancelled by user'),
    })
    .optional()
    .default({ reason: 'Cancelled by user' }),
};

module.exports = {
  createPurchaseSchema,
  updatePurchaseSchema,
  purchaseIdParamSchema,
  receivePurchaseSchema,
  cancelPurchaseSchema,
};
