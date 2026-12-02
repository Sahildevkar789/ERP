const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const customerService = require('./customer.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const list = asyncHandler(async (req, res) => {
  const data = await customerService.listCustomers(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Customers fetched successfully'));
});

const getById = asyncHandler(async (req, res) => {
  const data = await customerService.getCustomerById(
    req.user.companyId,
    req.params.id
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Customer details fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const customer = await customerService.createCustomer(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, { customer }, 'Customer created successfully'));
});

const update = asyncHandler(async (req, res) => {
  const customer = await customerService.updateCustomer(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { customer }, 'Customer updated successfully'));
});

module.exports = {
  list,
  getById,
  create,
  update,
};
