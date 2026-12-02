const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const ADJUSTMENT_TYPES = [
  'opening_stock',
  'purchase_receipt',
  'sale',
  'adjustment_in',
  'adjustment_out',
  'sales_return',
  'purchase_return',
  'damaged',
  'correction',
];

const stockAdjustmentSchema = {
  body: z.object({
    productId: z.string().regex(objectIdRegex, 'Invalid productId'),
    warehouseId: z.string().regex(objectIdRegex, 'Invalid warehouseId'),
    type: z.enum(ADJUSTMENT_TYPES),
    quantity: z
      .number()
      .int()
      .refine((v) => v !== 0, 'Quantity cannot be zero'),
    direction: z.enum(['in', 'out']).optional(),
    reason: z.string().trim().min(2, 'Reason is required').max(300),
    notes: z.string().trim().max(500).optional().default(''),
    referenceType: z
      .enum(['Purchase', 'GoodsReceipt', 'Order', 'Adjustment', 'Transfer'])
      .optional()
      .default('Adjustment'),
    referenceId: z
      .string()
      .regex(objectIdRegex, 'Invalid referenceId')
      .nullable()
      .optional(),
    idempotencyKey: z.string().trim().max(120).optional(),
  }),
};

const stockTransferSchema = {
  body: z
    .object({
      productId: z.string().regex(objectIdRegex, 'Invalid productId'),
      fromWarehouseId: z.string().regex(objectIdRegex, 'Invalid fromWarehouseId'),
      toWarehouseId: z.string().regex(objectIdRegex, 'Invalid toWarehouseId'),
      quantity: z.number().int().positive('Transfer quantity must be > 0'),
      reason: z.string().trim().min(2, 'Reason is required').max(300),
      notes: z.string().trim().max(500).optional().default(''),
      idempotencyKey: z.string().trim().max(120).optional(),
    })
    .refine((d) => d.fromWarehouseId !== d.toWarehouseId, {
      message: 'Source and destination warehouses must be different',
      path: ['toWarehouseId'],
    }),
};

module.exports = {
  stockAdjustmentSchema,
  stockTransferSchema,
  ADJUSTMENT_TYPES,
};
