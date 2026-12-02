const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})?$/,
    'Invalid GSTIN format'
  )
  .optional()
  .or(z.literal(''));

const addressSchema = z
  .object({
    line1: z.string().trim().max(200).optional().default(''),
    city: z.string().trim().max(100).optional().default(''),
    state: z.string().trim().max(100).optional().default(''),
    postalCode: z.string().trim().max(20).optional().default(''),
    country: z.string().trim().max(100).optional().default('India'),
  })
  .optional()
  .default({});

const createCustomerSchema = {
  body: z.object({
    name: z.string().trim().min(2).max(140),
    customerCode: z.string().trim().toUpperCase().max(40).optional(),
    type: z
      .enum(['walk_in', 'retail', 'wholesale', 'ecommerce'])
      .optional()
      .default('retail'),
    email: z.string().trim().email().toLowerCase().optional().or(z.literal('')),
    phone: z.string().trim().max(20).optional().default(''),
    address: addressSchema,
    gstin: gstinSchema,
    creditLimitPaise: z.number().int().min(0).optional().default(0),
    notes: z.string().trim().max(500).optional().default(''),
    status: z.enum(['active', 'inactive']).optional().default('active'),
  }),
};

const updateCustomerSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid customer ID'),
  }),
  body: z.object({
    name: z.string().trim().min(2).max(140).optional(),
    type: z.enum(['walk_in', 'retail', 'wholesale', 'ecommerce']).optional(),
    email: z.string().trim().email().toLowerCase().optional().or(z.literal('')),
    phone: z.string().trim().max(20).optional(),
    address: addressSchema.optional(),
    gstin: gstinSchema,
    creditLimitPaise: z.number().int().min(0).optional(),
    notes: z.string().trim().max(500).optional(),
    status: z.enum(['active', 'inactive']).optional(),
  }),
};

const customerIdParamSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid customer ID'),
  }),
};

module.exports = {
  createCustomerSchema,
  updateCustomerSchema,
  customerIdParamSchema,
};
