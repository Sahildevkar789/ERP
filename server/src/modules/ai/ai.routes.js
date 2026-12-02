const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const aiController = require('./ai.controller');

const router = express.Router();

router.use(authenticate);
router.use(authorize('ai_insights', 'read'));

router.get('/forecast/sales', aiController.salesForecast);
router.get('/forecast/inventory', aiController.inventoryForecast);
router.get('/insights', aiController.insights);

module.exports = router;
