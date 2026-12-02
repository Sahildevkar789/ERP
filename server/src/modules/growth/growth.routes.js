const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const growthController = require('./growth.controller');
const {
  dateFilterQuerySchema,
  salesForecastQuerySchema,
  createCampaignSchema,
  updateCampaignSchema,
  campaignIdParamSchema,
  recordCampaignPerformanceSchema,
  createBusinessEventSchema,
  updateBusinessEventSchema,
} = require('./growth.validator');

const router = express.Router();

router.use(authenticate);

router.get(
  '/overview',
  authorize('growth_intelligence', 'read'),
  validate(dateFilterQuerySchema),
  growthController.getOverview
);

router.get(
  '/sales-trends',
  authorize('growth_intelligence', 'read'),
  validate(dateFilterQuerySchema),
  growthController.getSalesTrends
);

router.get(
  '/sales-trends/export',
  authorize('growth_intelligence', 'export'),
  validate(dateFilterQuerySchema),
  growthController.exportSalesTrendsCsv
);

router.get(
  '/seasonal-analysis',
  authorize('growth_intelligence', 'read'),
  growthController.getSeasonalAnalysis
);

router.get(
  '/events',
  authorize('growth_intelligence', 'read'),
  growthController.listEvents
);

router.post(
  '/events',
  csrfProtection,
  authorize('growth_intelligence', 'create'),
  validate(createBusinessEventSchema),
  growthController.createEvent
);

router.patch(
  '/events/:id',
  csrfProtection,
  authorize('growth_intelligence', 'update'),
  validate(updateBusinessEventSchema),
  growthController.updateEvent
);

router.get(
  '/forecast/sales',
  authorize('growth_intelligence', 'read'),
  validate(salesForecastQuerySchema),
  growthController.getSalesForecast
);

router.get(
  '/forecast/products',
  authorize('growth_intelligence', 'read'),
  growthController.getProductForecast
);

router.get(
  '/campaigns',
  authorize('growth_intelligence', 'read'),
  growthController.listCampaigns
);

router.get(
  '/campaigns/export',
  authorize('growth_intelligence', 'export'),
  growthController.exportCampaignsCsv
);

router.post(
  '/campaigns',
  csrfProtection,
  authorize('growth_intelligence', 'create'),
  validate(createCampaignSchema),
  growthController.createCampaign
);

router.patch(
  '/campaigns/:id',
  csrfProtection,
  authorize('growth_intelligence', 'update'),
  validate(updateCampaignSchema),
  growthController.updateCampaign
);

router.get(
  '/campaigns/:id/performance',
  authorize('growth_intelligence', 'read'),
  validate(campaignIdParamSchema),
  growthController.getCampaignPerformance
);

router.post(
  '/campaigns/:id/performance',
  csrfProtection,
  authorize('growth_intelligence', 'create'),
  validate(recordCampaignPerformanceSchema),
  growthController.recordCampaignPerformance
);

router.get(
  '/recommendations',
  authorize('growth_intelligence', 'read'),
  growthController.getRecommendations
);

router.get(
  '/integrations',
  authorize('growth_intelligence', 'read'),
  growthController.getIntegrations
);

module.exports = router;
