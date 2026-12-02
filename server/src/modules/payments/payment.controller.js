const ApiError = require('../../utils/ApiError');
const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const paymentService = require('./payment.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const list = asyncHandler(async (req, res) => {
  const data = await paymentService.listPayments(req.user.companyId, req.query);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Payments fetched successfully'));
});

const getById = asyncHandler(async (req, res) => {
  const data = await paymentService.getPaymentById(
    req.user.companyId,
    req.params.id
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Payment details fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const canApproveRefund =
    req.user.roleName === 'Company Admin' ||
    req.user.permissions.has('payments:approve');

  const payment = await paymentService.createPayment(
    req.user.companyId,
    req.user.userId,
    req.body,
    { canApproveRefund },
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, { payment }, 'Payment recorded successfully'));
});

const webhook = asyncHandler(async (req, res) => {
  const signature = req.get('x-webhook-signature');
  if (typeof req.rawBody !== 'string') {
    throw new ApiError(400, 'Raw request payload required for signature verification');
  }
  const payment = await paymentService.processPaymentWebhook(
    req.rawBody,
    signature,
    req.body
  );
  res
    .status(200)
    .json(new ApiResponse(200, { payment }, 'Webhook processed successfully'));
});

module.exports = {
  list,
  getById,
  create,
  webhook,
};
