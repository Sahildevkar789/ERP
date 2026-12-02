const ApiError = require('../../utils/ApiError');
const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const productService = require('./product.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const list = asyncHandler(async (req, res) => {
  const data = await productService.listProducts(req.user.companyId, req.query);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Products fetched successfully'));
});

const search = asyncHandler(async (req, res) => {
  const products = await productService.searchProducts(
    req.user.companyId,
    req.query.q,
    req.query.limit
  );
  res
    .status(200)
    .json(new ApiResponse(200, { products }, 'Products searched successfully'));
});

const getById = asyncHandler(async (req, res) => {
  const data = await productService.getProductById(
    req.user.companyId,
    req.params.id
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Product details fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const product = await productService.createProduct(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, { product }, 'Product created successfully'));
});

const update = asyncHandler(async (req, res) => {
  const product = await productService.updateProduct(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { product }, 'Product updated successfully'));
});

const remove = asyncHandler(async (req, res) => {
  await productService.deleteProduct(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, null, 'Product deleted successfully'));
});

const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'Image file is required');
  }
  const imageUrl = `/uploads/products/${req.file.filename}`;
  res
    .status(201)
    .json(new ApiResponse(201, { imageUrl }, 'Image uploaded successfully'));
});

const exportCsv = asyncHandler(async (req, res) => {
  const csv = await productService.exportProductsCsv(req.user.companyId);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="retailflow-products.csv"'
  );
  res.status(200).send(csv);
});

const importCsv = asyncHandler(async (req, res) => {
  const csvText = req.file
    ? req.file.buffer.toString('utf-8')
    : req.body?.csv;

  if (!csvText) {
    throw new ApiError(400, 'CSV file or csv text payload is required');
  }

  const result = await productService.importProductsCsv(
    req.user.companyId,
    req.user.userId,
    csvText,
    getRequestContext(req)
  );

  res
    .status(200)
    .json(new ApiResponse(200, result, 'Product CSV import processed'));
});

module.exports = {
  list,
  search,
  getById,
  create,
  update,
  remove,
  uploadImage,
  exportCsv,
  importCsv,
};
