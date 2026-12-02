const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const aiService = require('./ai.service');

const salesForecast = asyncHandler(async (req, res) => {
  const horizon = Number(req.query.horizon) === 7 ? 7 : 30;
  const data = await aiService.getSalesForecast(req.user.companyId, horizon);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Sales forecast generated'));
});

const inventoryForecast = asyncHandler(async (req, res) => {
  const data = await aiService.getInventoryForecast(req.user.companyId);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Inventory demand forecast generated'));
});

const insights = asyncHandler(async (req, res) => {
  const data = await aiService.getBusinessInsights(req.user.companyId);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Business insights generated'));
});

module.exports = {
  salesForecast,
  inventoryForecast,
  insights,
};
