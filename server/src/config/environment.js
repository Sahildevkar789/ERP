const path = require('path');
const dotenv = require('dotenv');
const { z } = require('zod');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const environmentSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  MONGODB_URI: z
    .string()
    .trim()
    .min(1, 'MONGODB_URI is required')
    .default('mongodb://127.0.0.1:27017/retailflow_erp'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16, 'JWT_ACCESS_SECRET must be at least 16 characters')
    .default('dev_access_secret_replace_in_production'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16, 'JWT_REFRESH_SECRET must be at least 16 characters')
    .default('dev_refresh_secret_replace_in_production'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  CLIENT_URL: z.string().url().default('http://localhost:5173'),
  AI_SERVICE_URL: z.string().url().default('http://localhost:8000'),
  AI_SERVICE_SECRET: z
    .string()
    .min(12)
    .default('dev_internal_ai_service_secret_replace_in_production'),
  PAYMENT_WEBHOOK_SECRET: z
    .string()
    .min(12)
    .default('dev_payment_webhook_secret'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(8).max(14).default(10),
  REQUIRE_TRANSACTIONS: z.coerce.boolean().default(false),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).optional(),
  EMAIL_TRANSPORT: z.enum(['smtp', 'memory']).default('memory'),
  SMTP_HOST: z.string().trim().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.coerce.boolean().default(false),
  SMTP_USER: z.string().trim().default(''),
  SMTP_PASS: z.string().default(''),
  EMAIL_FROM: z.string().trim().default('no-reply@retailflow.local'),
  FRONTEND_RESET_URL: z.string().url().optional(),
  RAZORPAY_KEY_ID: z.string().trim().default(''),
  RAZORPAY_KEY_SECRET: z.string().trim().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().trim().default(''),
  RAZORPAY_MODE: z.enum(['test', 'live']).default('test'),
});

function validateEnvironment(rawEnv = process.env) {
  const parsed = environmentSchema.safeParse(rawEnv);

  if (!parsed.success) {
    console.error(
      'Invalid environment configuration:',
      parsed.error.flatten().fieldErrors
    );
    throw new Error('Environment validation failed');
  }

  const data = parsed.data;
  if (data.EMAIL_TRANSPORT === 'smtp' && !data.SMTP_HOST) {
    throw new Error('SMTP_HOST is required when EMAIL_TRANSPORT=smtp');
  }
  if (data.NODE_ENV === 'production') {
    const devDefaults = [
      ['JWT_ACCESS_SECRET', data.JWT_ACCESS_SECRET],
      ['JWT_REFRESH_SECRET', data.JWT_REFRESH_SECRET],
      ['AI_SERVICE_SECRET', data.AI_SERVICE_SECRET],
      ['PAYMENT_WEBHOOK_SECRET', data.PAYMENT_WEBHOOK_SECRET],
    ].filter(([, val]) => String(val).startsWith('dev_'));

    if (devDefaults.length > 0) {
      throw new Error(
        `Production environment cannot use development default secrets: ${devDefaults.map(([k]) => k).join(', ')}`
      );
    }
    if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
      throw new Error(
        'Production JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct'
      );
    }
  }

  return Object.freeze(data);
}

const initialEnvironment = validateEnvironment(process.env);
const environment = Object.freeze({
  ...initialEnvironment,
  validateEnvironment,
});

module.exports = environment;
