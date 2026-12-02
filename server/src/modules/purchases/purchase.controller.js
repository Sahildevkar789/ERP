const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const purchaseService = require('./purchase.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const list = asyncHandler(async (req, res) => {
  const data = await purchaseService.listPurchases(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Purchase orders fetched successfully'));
});

const getById = asyncHandler(async (req, res) => {
  const data = await purchaseService.getPurchaseById(
    req.user.companyId,
    req.params.id
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Purchase order fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.createPurchase(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, { purchase }, 'Purchase order created successfully'));
});

const update = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.updatePurchase(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { purchase }, 'Purchase order updated successfully'));
});

const approve = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.approvePurchase(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(
      new ApiResponse(200, { purchase }, 'Purchase order approved successfully')
    );
});

const receive = asyncHandler(async (req, res) => {
  const result = await purchaseService.receivePurchase(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, result, 'Goods receipt recorded successfully'));
});

const cancel = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.cancelPurchase(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body?.reason,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(
      new ApiResponse(200, { purchase }, 'Purchase order cancelled successfully')
    );
});

module.exports = {
  list,
  getById,
  create,
  update,
  approve,
  receive,
  cancel,
};
