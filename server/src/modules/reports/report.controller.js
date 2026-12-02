const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const reportService = require('./report.service');

const sales = asyncHandler(async (req, res) => {
  const data = await reportService.getSalesReport(
    req.user.companyId,
    req.query
  );
  res.status(200).json(new ApiResponse(200, data, 'Sales report generated'));
});

const inventory = asyncHandler(async (req, res) => {
  const data = await reportService.getInventoryReport(req.user.companyId);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Inventory report generated'));
});

const purchases = asyncHandler(async (req, res) => {
  const data = await reportService.getPurchasesReport(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Purchases report generated'));
});

const expenses = asyncHandler(async (req, res) => {
  const data = await reportService.getExpensesReport(
    req.user.companyId,
    req.query
  );
  res.status(200).json(new ApiResponse(200, data, 'Expenses report generated'));
});

const profit = asyncHandler(async (req, res) => {
  const data = await reportService.getProfitReport(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Profit estimate report generated'));
});

module.exports = {
  sales,
  inventory,
  purchases,
  expenses,
  profit,
};
