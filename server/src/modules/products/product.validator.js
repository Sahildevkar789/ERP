const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const UNIT_VALUES = ['pcs', 'kg', 'g', 'l', 'ml', 'box', 'pack', 'dozen'];

const createProductSchema = {
  body: z.object({
    name: z.string().trim().min(2).max(160),
    sku: z.string().trim().min(2).max(64).toUpperCase(),
    barcode: z.string().trim().max(64).optional().default(''),
    description: z.string().trim().max(1000).optional().default(''),
    categoryId: z.string().regex(objectIdRegex, 'Invalid categoryId'),
    brand: z.string().trim().max(100).optional().default(''),
    imageUrl: z.string().trim().max(500).optional().default(''),
    costPricePaise: z.number().int().min(0),
    sellingPricePaise: z.number().int().min(0),
    mrpPaise: z.number().int().min(0).optional().default(0),
    taxRateBps: z.number().int().min(0).max(10000).optional().default(0),
    unit: z.enum(UNIT_VALUES).optional().default('pcs'),
    minimumStockLevel: z.number().int().min(0).optional().default(5),
    reorderLevel: z.number().int().min(0).optional().default(10),
    reorderQuantity: z.number().int().min(0).optional().default(20),
    trackInventory: z.boolean().optional().default(true),
    status: z.enum(['active', 'inactive', 'archived']).optional().default('active'),
  }),
};

const updateProductSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid product ID'),
  }),
  body: z.object({
    name: z.string().trim().min(2).max(160).optional(),
    sku: z.string().trim().min(2).max(64).toUpperCase().optional(),
    barcode: z.string().trim().max(64).optional(),
    description: z.string().trim().max(1000).optional(),
    categoryId: z.string().regex(objectIdRegex, 'Invalid categoryId').optional(),
    brand: z.string().trim().max(100).optional(),
    imageUrl: z.string().trim().max(500).optional(),
    costPricePaise: z.number().int().min(0).optional(),
    sellingPricePaise: z.number().int().min(0).optional(),
    mrpPaise: z.number().int().min(0).optional(),
    taxRateBps: z.number().int().min(0).max(10000).optional(),
    unit: z.enum(UNIT_VALUES).optional(),
    minimumStockLevel: z.number().int().min(0).optional(),
    reorderLevel: z.number().int().min(0).optional(),
    reorderQuantity: z.number().int().min(0).optional(),
    trackInventory: z.boolean().optional(),
    status: z.enum(['active', 'inactive', 'archived']).optional(),
  }),
};

const productIdParamSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid product ID'),
  }),
};

module.exports = {
  createProductSchema,
  updateProductSchema,
  productIdParamSchema,
};
