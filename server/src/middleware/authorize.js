const ApiError = require('../utils/ApiError');

function authorize(resource, action) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required'));
    }

    if (req.user.roleName === 'Company Admin') {
      return next();
    }

    const permissionCode = `${resource}:${action}`;
    if (!req.user.permissions || !req.user.permissions.has(permissionCode)) {
      return next(
        new ApiError(
          403,
          `Forbidden: missing permission '${permissionCode}'`
        )
      );
    }

    return next();
  };
}

function authorizeRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required'));
    }

    if (!allowedRoles.includes(req.user.roleName)) {
      return next(new ApiError(403, 'Forbidden: insufficient role privileges'));
    }

    return next();
  };
}

module.exports = {
  authorize,
  authorizeRoles,
};
