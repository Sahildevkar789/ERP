const ApiError = require('../../utils/ApiError');
const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const razorpayService = require('./razorpay.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const getDemoCatalog = asyncHandler(async (_req, res) => {
  const data = await razorpayService.getPublicDemoCatalog();
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Controlled demo catalog fetched successfully'));
});

const createOrder = asyncHandler(async (req, res) => {
  const data = await razorpayService.createRazorpayOrder(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, data, 'Razorpay checkout order created'));
});

const verifyPayment = asyncHandler(async (req, res) => {
  const data = await razorpayService.verifyRazorpayPayment(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Razorpay payment verified and settled'));
});

const recordFailure = asyncHandler(async (req, res) => {
  const payment = await razorpayService.recordRazorpayFailure(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { payment }, 'Failed payment recorded'));
});

const webhook = asyncHandler(async (req, res) => {
  const signature = req.get('x-razorpay-signature');
  const eventId = req.get('x-razorpay-event-id');
  if (typeof req.rawBody !== 'string') {
    throw new ApiError(400, 'Raw request payload required for Razorpay webhook verification');
  }
  const result = await razorpayService.processRazorpayWebhook(
    req.rawBody,
    signature,
    eventId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Razorpay webhook processed'));
});

const listPayments = asyncHandler(async (req, res) => {
  const data = await razorpayService.listRazorpayPayments(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Razorpay payments fetched successfully'));
});

module.exports = {
  getDemoCatalog,
  createOrder,
  verifyPayment,
  recordFailure,
  webhook,
  listPayments,
};
