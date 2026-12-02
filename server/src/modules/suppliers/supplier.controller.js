const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const supplierService = require('./supplier.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const list = asyncHandler(async (req, res) => {
  const data = await supplierService.listSuppliers(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Suppliers fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const supplier = await supplierService.createSupplier(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, { supplier }, 'Supplier created successfully'));
});

const update = asyncHandler(async (req, res) => {
  const supplier = await supplierService.updateSupplier(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { supplier }, 'Supplier updated successfully'));
});

const remove = asyncHandler(async (req, res) => {
  await supplierService.deleteSupplier(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, null, 'Supplier deleted successfully'));
});

module.exports = {
  list,
  create,
  update,
  remove,
};
