const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const inventoryService = require('./inventory.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const list = asyncHandler(async (req, res) => {
  const data = await inventoryService.listInventory(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Inventory fetched successfully'));
});

const lowStock = asyncHandler(async (req, res) => {
  const data = await inventoryService.listLowStock(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Low stock items fetched successfully'));
});

const movements = asyncHandler(async (req, res) => {
  const data = await inventoryService.listStockMovements(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(
      new ApiResponse(200, data, 'Stock movements fetched successfully')
    );
});

const createAdjustment = asyncHandler(async (req, res) => {
  const result = await inventoryService.adjustStock(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, result, 'Stock adjustment recorded successfully'));
});

const createTransfer = asyncHandler(async (req, res) => {
  const result = await inventoryService.transferStock(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, result, 'Stock transfer completed successfully'));
});

module.exports = {
  list,
  lowStock,
  movements,
  createAdjustment,
  createTransfer,
};
