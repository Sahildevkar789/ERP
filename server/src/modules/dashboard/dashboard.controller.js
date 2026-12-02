const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const dashboardService = require('./dashboard.service');

const getOverview = asyncHandler(async (req, res) => {
  const data = await dashboardService.getDashboardOverview(
    req.user.companyId,
    req.query.range
  );

  res
    .status(200)
    .json(new ApiResponse(200, data, 'Dashboard overview fetched successfully'));
});

const getSummary = asyncHandler(async (req, res) => {
  const data = await dashboardService.getDashboardSummary(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Dashboard summary fetched successfully'));
});

const getSalesChart = asyncHandler(async (req, res) => {
  const overview = await dashboardService.getDashboardOverview(
    req.user.companyId,
    req.query.range
  );
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        {
          salesOverview: overview.charts.salesOverview,
          revenueTrends: overview.charts.revenueTrends,
        },
        'Dashboard sales chart fetched successfully'
      )
    );
});

const getTopProducts = asyncHandler(async (req, res) => {
  const overview = await dashboardService.getDashboardOverview(
    req.user.companyId,
    req.query.range
  );
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { products: overview.charts.topSellingProducts },
        'Top products fetched successfully'
      )
    );
});

const getLowStock = asyncHandler(async (req, res) => {
  const overview = await dashboardService.getDashboardOverview(
    req.user.companyId,
    req.query.range
  );
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { items: overview.tables.lowStockProducts },
        'Low stock items fetched successfully'
      )
    );
});

const getRecentOrders = asyncHandler(async (req, res) => {
  const overview = await dashboardService.getDashboardOverview(
    req.user.companyId,
    req.query.range
  );
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { orders: overview.tables.recentOrders },
        'Recent orders fetched successfully'
      )
    );
});

module.exports = {
  getOverview,
  getSummary,
  getSalesChart,
  getTopProducts,
  getLowStock,
  getRecentOrders,
};
