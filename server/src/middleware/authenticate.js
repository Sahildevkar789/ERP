const jwt = require('jsonwebtoken');
const env = require('../config/environment');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { User, Company, Role } = require('../models');

const authenticate = asyncHandler(async (req, _res, next) => {
  const cookieToken = req.cookies?.accessToken;
  const authHeader = req.get('authorization');
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : null;

  const token = cookieToken || bearerToken;

  if (!token) {
    throw new ApiError(401, 'Authentication required');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new ApiError(401, 'Access token has expired');
    }
    throw new ApiError(401, 'Invalid access token');
  }

  const user = await User.findById(decoded.sub).lean();
  if (!user || user.status !== 'active') {
    throw new ApiError(401, 'User account is inactive or unavailable');
  }

  if (
    user.passwordChangedAt &&
    decoded.iat &&
    decoded.iat * 1000 < new Date(user.passwordChangedAt).getTime() - 1000
  ) {
    throw new ApiError(
      401,
      'Session invalidated due to password change. Please log in again.'
    );
  }

  const [company, role] = await Promise.all([
    Company.findById(user.companyId).lean(),
    Role.findOne({ _id: user.roleId, companyId: user.companyId }).lean(),
  ]);

  if (!company || company.status !== 'active') {
    throw new ApiError(403, 'Company account is inactive or suspended');
  }

  if (!role || role.status !== 'active') {
    throw new ApiError(403, 'Assigned role is inactive or unavailable');
  }

  req.user = {
    userId: user._id.toString(),
    companyId: user.companyId.toString(),
    email: user.email,
    name: user.name,
    roleId: role._id.toString(),
    roleName: role.name,
    permissions: new Set(role.permissionCodes || []),
  };

  next();
});

module.exports = authenticate;
