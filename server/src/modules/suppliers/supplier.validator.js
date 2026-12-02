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

const createSupplierSchema = {
  body: z.object({
    name: z.string().trim().min(2).max(140),
    code: z.string().trim().toUpperCase().max(40).optional(),
    contactPerson: z.string().trim().max(100).optional().default(''),
    email: z.string().trim().email().toLowerCase().optional().or(z.literal('')),
    phone: z.string().trim().min(7).max(20),
    address: addressSchema,
    gstin: gstinSchema,
    paymentTermsDays: z.number().int().min(0).optional().default(30),
    notes: z.string().trim().max(500).optional().default(''),
    status: z.enum(['active', 'inactive']).optional().default('active'),
  }),
};

const updateSupplierSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid supplier ID'),
  }),
  body: z.object({
    name: z.string().trim().min(2).max(140).optional(),
    code: z.string().trim().toUpperCase().max(40).optional(),
    contactPerson: z.string().trim().max(100).optional(),
    email: z.string().trim().email().toLowerCase().optional().or(z.literal('')),
    phone: z.string().trim().min(7).max(20).optional(),
    address: addressSchema.optional(),
    gstin: gstinSchema,
    paymentTermsDays: z.number().int().min(0).optional(),
    notes: z.string().trim().max(500).optional(),
    status: z.enum(['active', 'inactive']).optional(),
  }),
};

const supplierIdParamSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid supplier ID'),
  }),
};

module.exports = {
  createSupplierSchema,
  updateSupplierSchema,
  supplierIdParamSchema,
};
