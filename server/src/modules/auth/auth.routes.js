const express = require('express');
const validate = require('../../middleware/validate');
const authenticate = require('../../middleware/authenticate');
const { csrfProtection } = require('../../middleware/csrf');
const { authLimiter } = require('../../middleware/rateLimiter');
const authController = require('./auth.controller');
const {
  registerSchema,
  loginSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} = require('./auth.validator');

const router = express.Router();

/**
 * @openapi
 * /auth/csrf-token:
 *   get:
 *     summary: Issue a CSRF token cookie for double-submit protection
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: CSRF token issued
 */
router.get('/csrf-token', authController.getCsrfToken);

/**
 * @openapi
 * /auth/register:
 *   post:
 *     summary: Register a new company and Company Admin account
 *     tags: [Auth]
 *     responses:
 *       201:
 *         description: Company and admin user created
 */
router.post(
  '/register',
  authLimiter,
  validate(registerSchema),
  authController.register
);

/**
 * @openapi
 * /auth/login:
 *   post:
 *     summary: Log in with email and password
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: Authenticated session established via HttpOnly cookies
 */
router.post(
  '/login',
  authLimiter,
  validate(loginSchema),
  authController.login
);

router.post('/logout', csrfProtection, authController.logout);
router.post('/refresh', csrfProtection, authController.refresh);
router.get('/me', authenticate, authController.me);

router.post(
  '/change-password',
  authLimiter,
  authenticate,
  csrfProtection,
  validate(changePasswordSchema),
  authController.changePassword
);

router.post(
  '/forgot-password',
  authLimiter,
  validate(forgotPasswordSchema),
  authController.forgotPassword
);

router.post(
  '/reset-password',
  authLimiter,
  validate(resetPasswordSchema),
  authController.resetPassword
);

module.exports = router;
