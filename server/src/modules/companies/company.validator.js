const { z } = require('zod');
const { ROLE_NAMES } = require('../../constants/rbac');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const updateCompanySchema = {
  body: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      businessType: z
        .enum([
          'retail_shop',
          'supermarket',
          'wholesaler',
          'distributor',
          'ecommerce',
          'multi_branch',
          'other',
        ])
        .optional(),
      email: z.string().trim().email().toLowerCase().optional(),
      phone: z.string().trim().min(7).max(20).optional(),
      gstin: z
        .string()
        .trim()
        .toUpperCase()
        .regex(
          /^([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})?$/,
          'Invalid GSTIN format'
        )
        .optional(),
      currency: z.string().trim().toUpperCase().length(3).optional(),
      timezone: z.string().trim().min(2).max(60).optional(),
      logoUrl: z.string().trim().max(500).optional(),
      address: z
        .object({
          line1: z.string().trim().max(200).optional(),
          line2: z.string().trim().max(200).optional(),
          city: z.string().trim().max(100).optional(),
          state: z.string().trim().max(100).optional(),
          postalCode: z.string().trim().max(20).optional(),
          country: z.string().trim().max(100).optional(),
        })
        .optional(),
      settings: z
        .object({
          allowNegativeInventory: z.boolean().optional(),
          invoicePrefix: z.string().trim().toUpperCase().min(1).max(12).optional(),
          taxEnabled: z.boolean().optional(),
        })
        .optional(),
    })
    .strict(),
};

const createCompanyUserSchema = {
  body: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().toLowerCase(),
    phone: z.string().trim().max(20).optional().default(''),
    password: z.string().min(8).max(72),
    roleName: z.enum(ROLE_NAMES).optional(),
    roleId: z.string().regex(objectIdRegex, 'Invalid roleId').optional(),
  }),
};

const updateCompanyUserSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid user ID'),
  }),
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().max(20).optional(),
    roleName: z.enum(ROLE_NAMES).optional(),
    roleId: z.string().regex(objectIdRegex, 'Invalid roleId').optional(),
    status: z.enum(['active', 'inactive', 'locked']).optional(),
  }),
};

module.exports = {
  updateCompanySchema,
  createCompanyUserSchema,
  updateCompanyUserSchema,
};
