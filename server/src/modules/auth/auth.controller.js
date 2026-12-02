const env = require('../../config/environment');
const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const {
  issueCsrfToken,
  CSRF_COOKIE_NAME,
  getCsrfCookieOptions,
} = require('../../middleware/csrf');
const authService = require('./auth.service');

function getCookieBaseOptions() {
  const isProd = env.NODE_ENV === 'production';
  const sameSite = env.COOKIE_SAME_SITE || 'lax';
  return {
    httpOnly: true,
    secure: isProd || sameSite === 'none',
    sameSite,
  };
}

function setAuthCookies(res, accessToken, refreshToken) {
  const base = getCookieBaseOptions();
  const accessMaxAge = authService.parseDurationToMs(
    env.JWT_ACCESS_EXPIRES_IN,
    15 * 60 * 1000
  );
  const refreshMaxAge = authService.parseDurationToMs(
    env.JWT_REFRESH_EXPIRES_IN,
    7 * 24 * 60 * 60 * 1000
  );

  res.cookie('accessToken', accessToken, {
    ...base,
    path: '/',
    maxAge: accessMaxAge,
  });

  res.cookie('refreshToken', refreshToken, {
    ...base,
    path: '/api/v1/auth',
    maxAge: refreshMaxAge,
  });

  return issueCsrfToken(res);
}

function clearAuthCookies(res) {
  const base = getCookieBaseOptions();
  res.clearCookie('accessToken', { ...base, path: '/' });
  res.clearCookie('refreshToken', { ...base, path: '/api/v1/auth' });
  res.clearCookie(CSRF_COOKIE_NAME, {
    ...getCsrfCookieOptions(),
    maxAge: undefined,
  });
}

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const getCsrfToken = asyncHandler(async (_req, res) => {
  const csrfToken = issueCsrfToken(res);
  res
    .status(200)
    .json(new ApiResponse(200, { csrfToken }, 'CSRF token issued'));
});

const register = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } =
    await authService.registerCompanyAndAdmin(
      req.body,
      getRequestContext(req)
    );

  const csrfToken = setAuthCookies(res, accessToken, refreshToken);

  res.status(201).json(
    new ApiResponse(
      201,
      { user, csrfToken },
      'Company and admin account registered successfully'
    )
  );
});

const login = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await authService.loginUser(
    req.body,
    getRequestContext(req)
  );

  const csrfToken = setAuthCookies(res, accessToken, refreshToken);

  res
    .status(200)
    .json(new ApiResponse(200, { user, csrfToken }, 'Logged in successfully'));
});

const refresh = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.refreshToken;
  const { user, accessToken, refreshToken } = await authService.refreshSession(
    rawRefreshToken,
    getRequestContext(req)
  );

  const csrfToken = setAuthCookies(res, accessToken, refreshToken);

  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { user, csrfToken },
        'Session refreshed successfully'
      )
    );
});

const logout = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.refreshToken;
  await authService.logoutSession(rawRefreshToken, getRequestContext(req));
  clearAuthCookies(res);

  res
    .status(200)
    .json(new ApiResponse(200, null, 'Logged out successfully'));
});

const me = asyncHandler(async (req, res) => {
  const user = await authService.getCurrentProfile(
    req.user.userId,
    req.user.companyId
  );

  res
    .status(200)
    .json(new ApiResponse(200, { user }, 'Current user profile fetched'));
});

const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(
    req.user.userId,
    req.user.companyId,
    req.body,
    getRequestContext(req)
  );
  clearAuthCookies(res);

  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        null,
        'Password changed successfully. Please log in again.'
      )
    );
});

const forgotPassword = asyncHandler(async (req, res) => {
  const result = await authService.forgotPassword(
    req.body.email,
    getRequestContext(req)
  );

  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        result,
        'If an account exists for that email, reset instructions have been generated.'
      )
    );
});

const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword(req.body, getRequestContext(req));
  clearAuthCookies(res);

  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        null,
        'Password reset successfully. Please log in with your new password.'
      )
    );
});

module.exports = {
  getCsrfToken,
  register,
  login,
  refresh,
  logout,
  me,
  changePassword,
  forgotPassword,
  resetPassword,
};
