const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const growthAnalytics = require('./growth.analytics.service');
const growthAi = require('./growth.ai.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const getOverview = asyncHandler(async (req, res) => {
  const [sales, campaigns, recs, seasonal] = await Promise.all([
    growthAnalytics.computeSalesAnalytics(req.user.companyId, req.query),
    growthAnalytics.listCampaigns(req.user.companyId),
    growthAi.generateRecommendations(req.user.companyId, req.user.userId),
    growthAnalytics.computeSeasonalAnalysis(req.user.companyId),
  ]);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        sales,
        marketingSummary: campaigns.summary,
        channelPerformance: campaigns.channelPerformance,
        recommendationsCount: recs.recommendations.length,
        topRecommendations: recs.recommendations.slice(0, 3),
        upcomingEventsCount: (seasonal.upcomingOpportunities || []).length,
        upcomingOpportunities: seasonal.upcomingOpportunities || [],
        integrations: growthAi.getExternalIntegrationStatus(),
      },
      'Growth Intelligence overview fetched successfully'
    )
  );
});

const getSalesTrends = asyncHandler(async (req, res) => {
  const data = await growthAnalytics.computeSalesAnalytics(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Sales trends fetched successfully'));
});

const exportSalesTrendsCsv = asyncHandler(async (req, res) => {
  const analytics = await growthAnalytics.computeSalesAnalytics(
    req.user.companyId,
    req.query
  );
  const csv = growthAnalytics.buildSalesTrendsCsv(analytics);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="retailflow-sales-trends.csv"'
  );
  res.status(200).send(csv);
});

const getSeasonalAnalysis = asyncHandler(async (req, res) => {
  const data = await growthAnalytics.computeSeasonalAnalysis(req.user.companyId);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Seasonal analysis fetched successfully'));
});

const listEvents = asyncHandler(async (req, res) => {
  const events = await growthAnalytics.listBusinessEvents(req.user.companyId);
  res
    .status(200)
    .json(new ApiResponse(200, { events }, 'Business calendar events fetched'));
});

const createEvent = asyncHandler(async (req, res) => {
  const event = await growthAnalytics.createBusinessEvent(
    req.user.companyId,
    req.user.userId,
    req.body
  );
  res
    .status(201)
    .json(new ApiResponse(201, { event }, 'Business calendar event created'));
});

const updateEvent = asyncHandler(async (req, res) => {
  const event = await growthAnalytics.updateBusinessEvent(
    req.user.companyId,
    req.params.id,
    req.body
  );
  res
    .status(200)
    .json(new ApiResponse(200, { event }, 'Business calendar event updated'));
});

const getSalesForecast = asyncHandler(async (req, res) => {
  const forecast = await growthAi.getGrowthSalesForecast(
    req.user.companyId,
    req.user.userId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, forecast, 'Growth sales forecast fetched'));
});

const getProductForecast = asyncHandler(async (req, res) => {
  const forecast = await growthAi.getProductDemandForecast(
    req.user.companyId,
    req.user.userId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, forecast, 'Product demand forecast fetched'));
});

const listCampaigns = asyncHandler(async (req, res) => {
  const data = await growthAnalytics.listCampaigns(req.user.companyId, req.query);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Marketing campaigns fetched successfully'));
});

const exportCampaignsCsv = asyncHandler(async (req, res) => {
  const data = await growthAnalytics.listCampaigns(req.user.companyId, req.query);
  const csv = growthAnalytics.buildCampaignsCsv(data);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="retailflow-marketing-campaigns.csv"'
  );
  res.status(200).send(csv);
});

const createCampaign = asyncHandler(async (req, res) => {
  const campaign = await growthAnalytics.createCampaign(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, { campaign }, 'Marketing campaign created'));
});

const updateCampaign = asyncHandler(async (req, res) => {
  const campaign = await growthAnalytics.updateCampaign(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { campaign }, 'Marketing campaign updated'));
});

const getCampaignPerformance = asyncHandler(async (req, res) => {
  const data = await growthAnalytics.getCampaignPerformance(
    req.user.companyId,
    req.params.id
  );
  res
    .status(200)
    .json(
      new ApiResponse(200, data, 'Campaign performance fetched successfully')
    );
});

const recordCampaignPerformance = asyncHandler(async (req, res) => {
  const data = await growthAnalytics.recordCampaignPerformance(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, data, 'Campaign performance snapshot recorded'));
});

const getRecommendations = asyncHandler(async (req, res) => {
  const data = await growthAi.generateRecommendations(
    req.user.companyId,
    req.user.userId
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'AI business recommendations generated'));
});

const getIntegrations = asyncHandler(async (_req, res) => {
  const data = growthAi.getExternalIntegrationStatus();
  res
    .status(200)
    .json(new ApiResponse(200, data, 'External analytics integration status fetched'));
});

module.exports = {
  getOverview,
  getSalesTrends,
  exportSalesTrendsCsv,
  getSeasonalAnalysis,
  listEvents,
  createEvent,
  updateEvent,
  getSalesForecast,
  getProductForecast,
  listCampaigns,
  exportCampaignsCsv,
  createCampaign,
  updateCampaign,
  getCampaignPerformance,
  recordCampaignPerformance,
  getRecommendations,
  getIntegrations,
};
