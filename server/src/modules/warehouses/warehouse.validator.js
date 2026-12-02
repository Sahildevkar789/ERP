const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createWarehouseSchema = {
  body: z.object({
    name: z.string().trim().min(2).max(120),
    code: z.string().trim().min(2).max(32).toUpperCase(),
    type: z.enum(['main', 'store', 'fulfillment', 'transit']).default('main'),
    managerId: z
      .string()
      .regex(objectIdRegex, 'Invalid managerId')
      .nullable()
      .optional(),
    phone: z.string().trim().max(20).optional().default(''),
    contactEmail: z
      .string()
      .trim()
      .email()
      .toLowerCase()
      .optional()
      .or(z.literal('')),
    address: z
      .object({
        line1: z.string().trim().max(200).optional().default(''),
        city: z.string().trim().max(100).optional().default(''),
        state: z.string().trim().max(100).optional().default(''),
        postalCode: z.string().trim().max(20).optional().default(''),
        country: z.string().trim().max(100).optional().default('India'),
      })
      .optional()
      .default({}),
    isDefault: z.boolean().optional().default(false),
    status: z.enum(['active', 'inactive']).optional().default('active'),
  }),
};

const updateWarehouseSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid warehouse ID'),
  }),
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    code: z.string().trim().min(2).max(32).toUpperCase().optional(),
    type: z.enum(['main', 'store', 'fulfillment', 'transit']).optional(),
    managerId: z
      .string()
      .regex(objectIdRegex, 'Invalid managerId')
      .nullable()
      .optional(),
    phone: z.string().trim().max(20).optional(),
    contactEmail: z
      .string()
      .trim()
      .email()
      .toLowerCase()
      .optional()
      .or(z.literal('')),
    address: z
      .object({
        line1: z.string().trim().max(200).optional(),
        city: z.string().trim().max(100).optional(),
        state: z.string().trim().max(100).optional(),
        postalCode: z.string().trim().max(20).optional(),
        country: z.string().trim().max(100).optional(),
      })
      .optional(),
    isDefault: z.boolean().optional(),
    status: z.enum(['active', 'inactive']).optional(),
  }),
};

module.exports = {
  createWarehouseSchema,
  updateWarehouseSchema,
};
