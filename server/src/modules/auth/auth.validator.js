const { z } = require('zod');

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password cannot exceed 72 characters');

const registerSchema = {
  body: z.object({
    companyName: z.string().trim().min(2).max(120),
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
      .default('retail_shop'),
    companyEmail: z.string().trim().email().toLowerCase(),
    companyPhone: z.string().trim().min(7).max(20),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        /^([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})?$/,
        'Invalid GSTIN format'
      )
      .optional()
      .or(z.literal('')),
    currency: z.string().trim().toUpperCase().length(3).default('INR'),
    timezone: z.string().trim().min(2).max(60).default('Asia/Kolkata'),
    address: z
      .object({
        line1: z.string().trim().max(200).optional().default(''),
        line2: z.string().trim().max(200).optional().default(''),
        city: z.string().trim().max(100).optional().default(''),
        state: z.string().trim().max(100).optional().default(''),
        postalCode: z.string().trim().max(20).optional().default(''),
        country: z.string().trim().max(100).optional().default('India'),
      })
      .optional()
      .default({}),
    adminName: z.string().trim().min(2).max(100),
    email: z.string().trim().email().toLowerCase(),
    phone: z.string().trim().max(20).optional().default(''),
    password: passwordSchema,
  }),
};

const loginSchema = {
  body: z.object({
    email: z.string().trim().email().toLowerCase(),
    password: z.string().min(1, 'Password is required'),
  }),
};

const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
  }),
};

const forgotPasswordSchema = {
  body: z.object({
    email: z.string().trim().email().toLowerCase(),
  }),
};

const resetPasswordSchema = {
  body: z.object({
    token: z.string().trim().min(10, 'Reset token is required'),
    newPassword: passwordSchema,
  }),
};

module.exports = {
  registerSchema,
  loginSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
};
