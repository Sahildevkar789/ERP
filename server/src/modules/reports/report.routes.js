const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const reportController = require('./report.controller');

const router = express.Router();

router.use(authenticate);
router.use(authorize('reports', 'read'));

router.get('/sales', reportController.sales);
router.get('/inventory', reportController.inventory);
router.get('/purchases', reportController.purchases);
router.get('/expenses', reportController.expenses);
router.get('/profit', reportController.profit);

module.exports = router;
