const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const companyService = require('./company.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const getMe = asyncHandler(async (req, res) => {
  const data = await companyService.getCompanyProfile(req.user.companyId);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Company profile fetched successfully'));
});

const updateMe = asyncHandler(async (req, res) => {
  const company = await companyService.updateCompanyProfile(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(
      new ApiResponse(200, { company }, 'Company profile updated successfully')
    );
});

const listUsers = asyncHandler(async (req, res) => {
  const data = await companyService.listCompanyUsers(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Company users fetched successfully'));
});

const createUser = asyncHandler(async (req, res) => {
  const user = await companyService.createCompanyUser(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, { user }, 'Company user created successfully'));
});

const updateUser = asyncHandler(async (req, res) => {
  const user = await companyService.updateCompanyUser(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { user }, 'Company user updated successfully'));
});

module.exports = {
  getMe,
  updateMe,
  listUsers,
  createUser,
  updateUser,
};
