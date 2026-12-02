const express = require('express');
const authenticate = require('../../middleware/authenticate');
const dashboardController = require('./dashboard.controller');

const router = express.Router();

router.use(authenticate);

/**
 * @openapi
 * /dashboard/overview:
 *   get:
 *     summary: Fetch tenant-scoped ERP dashboard KPIs, charts, and summary tables
 *     tags: [Dashboard]
 *     responses:
 *       200:
 *         description: Dashboard overview data
 */
router.get('/overview', dashboardController.getOverview);
router.get('/summary', dashboardController.getSummary);
router.get('/sales-chart', dashboardController.getSalesChart);
router.get('/top-products', dashboardController.getTopProducts);
router.get('/low-stock', dashboardController.getLowStock);
router.get('/recent-orders', dashboardController.getRecentOrders);

module.exports = router;
