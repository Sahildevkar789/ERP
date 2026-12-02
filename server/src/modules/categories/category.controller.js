const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const categoryService = require('./category.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const list = asyncHandler(async (req, res) => {
  const data = await categoryService.listCategories(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Categories fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const category = await categoryService.createCategory(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, { category }, 'Category created successfully'));
});

const update = asyncHandler(async (req, res) => {
  const category = await categoryService.updateCategory(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { category }, 'Category updated successfully'));
});

const remove = asyncHandler(async (req, res) => {
  await categoryService.deleteCategory(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, null, 'Category deleted successfully'));
});

module.exports = {
  list,
  create,
  update,
  remove,
};
