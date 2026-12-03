const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const orderService = require('./order.service');
const orderImportService = require('./order.import.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const list = asyncHandler(async (req, res) => {
  const data = await orderService.listOrders(req.user.companyId, req.query);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Orders fetched successfully'));
});

const getById = asyncHandler(async (req, res) => {
  const data = await orderService.getOrderById(
    req.user.companyId,
    req.params.id
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Order fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const result = await orderService.executeSaleTransaction(
    req.user.companyId,
    req.user.userId,
    req.body,
    { channel: req.body.channel || 'direct', isPosCheckout: false },
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, result, 'Order created successfully'));
});

const cancel = asyncHandler(async (req, res) => {
  const order = await orderService.cancelOrder(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body?.reason,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { order }, 'Order cancelled successfully'));
});

const posProducts = asyncHandler(async (req, res) => {
  const products = await orderService.listPosProducts(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, { products }, 'POS products fetched'));
});

const posCheckout = asyncHandler(async (req, res) => {
  const result = await orderService.executeSaleTransaction(
    req.user.companyId,
    req.user.userId,
    req.body,
    { channel: 'pos', isPosCheckout: true },
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, result, 'POS checkout completed successfully'));
});

const downloadImportTemplate = asyncHandler(async (_req, res) => {
  const csv = orderImportService.getPastSalesCsvTemplate();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="retailflow-past-sales-template.csv"'
  );
  res.status(200).send(csv);
});

const importHistoryCsv = asyncHandler(async (req, res) => {
  const summary = await orderImportService.importHistoricalSalesCsv(
    req.user.companyId,
    req.user.userId,
    req.file?.buffer,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, summary, 'Historical sales CSV processed'));
});

module.exports = {
  list,
  getById,
  create,
  cancel,
  posProducts,
  posCheckout,
  downloadImportTemplate,
  importHistoryCsv,
};
