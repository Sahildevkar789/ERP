const { z } = require('zod');
const MarketingCampaign = require('../../models/MarketingCampaign.model');
const BusinessEvent = require('../../models/BusinessEvent.model');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const dateFilterQuerySchema = {
  query: z.object({
    range: z
      .enum(['today', '7d', '30d', '90d', '12m', 'custom'])
      .optional()
      .default('30d'),
    from: z.string().optional(),
    to: z.string().optional(),
    categoryId: z.string().regex(objectIdRegex, 'Invalid categoryId').optional(),
    productId: z.string().regex(objectIdRegex, 'Invalid productId').optional(),
    campaignId: z.string().regex(objectIdRegex, 'Invalid campaignId').optional(),
    channel: z.string().trim().optional(),
  }),
};

const salesForecastQuerySchema = {
  query: z.object({
    horizon: z.coerce
      .number()
      .int()
      .refine((v) => [7, 30, 90].includes(v), 'horizon must be 7, 30, or 90')
      .optional()
      .default(30),
    categoryId: z.string().regex(objectIdRegex, 'Invalid categoryId').optional(),
    productId: z.string().regex(objectIdRegex, 'Invalid productId').optional(),
  }),
};

const createCampaignSchema = {
  body: z
    .object({
      name: z.string().trim().min(2).max(140),
      objective: z.string().trim().min(2).max(200),
      channel: z.enum(MarketingCampaign.MARKETING_CHANNELS),
      startDate: z.coerce.date(),
      endDate: z.coerce.date(),
      budgetPaise: z.number().int().min(0),
      targetAudience: z.string().trim().max(300).optional().default(''),
      promotionDetails: z.string().trim().max(500).optional().default(''),
      utmCampaign: z
        .string()
        .trim()
        .min(2)
        .max(100)
        .regex(/^[a-zA-Z0-9_-]+$/, 'utmCampaign may only contain letters, numbers, - and _'),
      status: z.enum(MarketingCampaign.CAMPAIGN_STATUSES).optional().default('draft'),
    })
    .refine((val) => val.endDate >= val.startDate, {
      message: 'endDate must be on or after startDate',
      path: ['endDate'],
    }),
};

const updateCampaignSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid campaign ID'),
  }),
  body: z
    .object({
      name: z.string().trim().min(2).max(140).optional(),
      objective: z.string().trim().min(2).max(200).optional(),
      channel: z.enum(MarketingCampaign.MARKETING_CHANNELS).optional(),
      startDate: z.coerce.date().optional(),
      endDate: z.coerce.date().optional(),
      budgetPaise: z.number().int().min(0).optional(),
      targetAudience: z.string().trim().max(300).optional(),
      promotionDetails: z.string().trim().max(500).optional(),
      utmCampaign: z
        .string()
        .trim()
        .min(2)
        .max(100)
        .regex(/^[a-zA-Z0-9_-]+$/, 'utmCampaign may only contain letters, numbers, - and _')
        .optional(),
      status: z.enum(MarketingCampaign.CAMPAIGN_STATUSES).optional(),
    })
    .refine((val) => Object.keys(val).length > 0, {
      message: 'At least one field must be provided',
    }),
};

const campaignIdParamSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid campaign ID'),
  }),
};

const recordCampaignPerformanceSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid campaign ID'),
  }),
  body: z.object({
    periodStart: z.coerce.date().optional(),
    periodEnd: z.coerce.date().optional(),
    impressions: z.number().int().min(0).optional().default(0),
    clicks: z.number().int().min(0).optional().default(0),
    websiteVisitors: z.number().int().min(0).optional().default(0),
    leads: z.number().int().min(0).optional().default(0),
    ordersCount: z.number().int().min(0).optional().default(0),
    attributedRevenuePaise: z.number().int().min(0).optional().default(0),
    spendPaise: z.number().int().min(0).optional().default(0),
    notes: z.string().trim().max(400).optional().default(''),
  }),
};

const createBusinessEventSchema = {
  body: z
    .object({
      name: z.string().trim().min(2).max(120),
      eventType: z
        .enum(['season', 'festival', 'sale_event', 'regional_holiday', 'custom'])
        .optional()
        .default('festival'),
      seasonTag: z.enum(BusinessEvent.SEASON_TAGS).optional().default('festive'),
      startDate: z.coerce.date(),
      endDate: z.coerce.date(),
      isRecurringAnnual: z.boolean().optional().default(true),
      expectedLiftPercent: z.number().min(-90).max(500).optional().default(0),
      notes: z.string().trim().max(400).optional().default(''),
      isActive: z.boolean().optional().default(true),
    })
    .refine((val) => val.endDate >= val.startDate, {
      message: 'endDate must be on or after startDate',
      path: ['endDate'],
    }),
};

const updateBusinessEventSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid event ID'),
  }),
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    eventType: z
      .enum(['season', 'festival', 'sale_event', 'regional_holiday', 'custom'])
      .optional(),
    seasonTag: z.enum(BusinessEvent.SEASON_TAGS).optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    isRecurringAnnual: z.boolean().optional(),
    expectedLiftPercent: z.number().min(-90).max(500).optional(),
    notes: z.string().trim().max(400).optional(),
    isActive: z.boolean().optional(),
  }),
};

module.exports = {
  dateFilterQuerySchema,
  salesForecastQuerySchema,
  createCampaignSchema,
  updateCampaignSchema,
  campaignIdParamSchema,
  recordCampaignPerformanceSchema,
  createBusinessEventSchema,
  updateBusinessEventSchema,
};
