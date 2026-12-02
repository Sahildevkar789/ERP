const ApiError = require('../utils/ApiError');
const { generateRandomToken } = require('../utils/crypto');
const env = require('../config/environment');

const CSRF_COOKIE_NAME = 'csrfToken';
const CSRF_HEADER_NAME = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function getCsrfCookieOptions() {
  const isProd = env.NODE_ENV === 'production';
  const sameSite = env.COOKIE_SAME_SITE || 'lax';
  return {
    httpOnly: false,
    secure: isProd || sameSite === 'none',
    sameSite,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

function issueCsrfToken(res) {
  const token = generateRandomToken(24);
  res.cookie(CSRF_COOKIE_NAME, token, getCsrfCookieOptions());
  return token;
}

function csrfProtection(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  // Enforce double-submit CSRF validation whenever cookie-based auth is present
  const usesCookieAuth = Boolean(
    req.cookies && (req.cookies.accessToken || req.cookies.refreshToken)
  );
  if (!usesCookieAuth) {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get(CSRF_HEADER_NAME);

  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return next(new ApiError(403, 'Invalid or missing CSRF token'));
  }

  return next();
}

module.exports = {
  CSRF_COOKIE_NAME,
  issueCsrfToken,
  csrfProtection,
  getCsrfCookieOptions,
};
