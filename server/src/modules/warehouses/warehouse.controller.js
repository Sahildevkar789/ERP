const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const warehouseService = require('./warehouse.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const list = asyncHandler(async (req, res) => {
  const data = await warehouseService.listWarehouses(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Warehouses fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const warehouse = await warehouseService.createWarehouse(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, { warehouse }, 'Warehouse created successfully'));
});

const update = asyncHandler(async (req, res) => {
  const warehouse = await warehouseService.updateWarehouse(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { warehouse }, 'Warehouse updated successfully'));
});

module.exports = {
  list,
  create,
  update,
};
