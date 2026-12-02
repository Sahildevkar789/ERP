const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const categoryController = require('./category.controller');
const {
  createCategorySchema,
  updateCategorySchema,
  categoryIdParamSchema,
} = require('./category.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('categories', 'read'), categoryController.list);

router.post(
  '/',
  csrfProtection,
  authorize('categories', 'create'),
  validate(createCategorySchema),
  categoryController.create
);

router.patch(
  '/:id',
  csrfProtection,
  authorize('categories', 'update'),
  validate(updateCategorySchema),
  categoryController.update
);

router.delete(
  '/:id',
  csrfProtection,
  authorize('categories', 'deactivate'),
  validate(categoryIdParamSchema),
  categoryController.remove
);

module.exports = router;
