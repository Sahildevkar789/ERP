const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const {
  uploadProductImage,
  uploadCsvMemory,
  validateImageMagicBytes,
} = require('../../middleware/upload');
const productController = require('./product.controller');
const {
  createProductSchema,
  updateProductSchema,
  productIdParamSchema,
} = require('./product.validator');

const router = express.Router();

router.use(authenticate);

// Static named routes BEFORE :id route
router.get('/search', authorize('products', 'read'), productController.search);
router.get(
  '/export',
  authorize('products', 'export'),
  productController.exportCsv
);
router.post(
  '/import',
  csrfProtection,
  authorize('products', 'create'),
  uploadCsvMemory.single('file'),
  productController.importCsv
);
router.post(
  '/upload-image',
  csrfProtection,
  authorize('products', 'create'),
  uploadProductImage.single('image'),
  validateImageMagicBytes,
  productController.uploadImage
);

router.get('/', authorize('products', 'read'), productController.list);

router.post(
  '/',
  csrfProtection,
  authorize('products', 'create'),
  validate(createProductSchema),
  productController.create
);

router.get(
  '/:id',
  authorize('products', 'read'),
  validate(productIdParamSchema),
  productController.getById
);

router.patch(
  '/:id',
  csrfProtection,
  authorize('products', 'update'),
  validate(updateProductSchema),
  productController.update
);

router.delete(
  '/:id',
  csrfProtection,
  authorize('products', 'deactivate'),
  validate(productIdParamSchema),
  productController.remove
);

module.exports = router;
