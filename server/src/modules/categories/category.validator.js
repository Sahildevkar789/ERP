const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createCategorySchema = {
  body: z.object({
    name: z.string().trim().min(2).max(100),
    slug: z.string().trim().toLowerCase().min(2).max(120).optional(),
    description: z.string().trim().max(500).optional().default(''),
    parentCategoryId: z
      .string()
      .regex(objectIdRegex, 'Invalid parentCategoryId')
      .nullable()
      .optional(),
    status: z.enum(['active', 'inactive']).optional().default('active'),
  }),
};

const updateCategorySchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid category ID'),
  }),
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    slug: z.string().trim().toLowerCase().min(2).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    parentCategoryId: z
      .string()
      .regex(objectIdRegex, 'Invalid parentCategoryId')
      .nullable()
      .optional(),
    status: z.enum(['active', 'inactive']).optional(),
  }),
};

const categoryIdParamSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid category ID'),
  }),
};

module.exports = {
  createCategorySchema,
  updateCategorySchema,
  categoryIdParamSchema,
};
