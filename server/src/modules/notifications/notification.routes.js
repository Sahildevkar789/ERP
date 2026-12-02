const express = require('express');
const { z } = require('zod');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const notificationController = require('./notification.controller');

const router = express.Router();

const idParamsSchema = {
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid notification ID'),
  }),
};

router.use(authenticate);

router.get(
  '/',
  authorize('notifications', 'read'),
  notificationController.list
);

router.patch(
  '/read-all',
  csrfProtection,
  authorize('notifications', 'read'),
  notificationController.markAllRead
);

router.patch(
  '/:id/read',
  csrfProtection,
  authorize('notifications', 'read'),
  validate(idParamsSchema),
  notificationController.markRead
);

module.exports = router;
