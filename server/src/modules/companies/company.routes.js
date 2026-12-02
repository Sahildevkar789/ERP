const express = require('express');
const authenticate = require('../../middleware/authenticate');
const { authorize } = require('../../middleware/authorize');
const { csrfProtection } = require('../../middleware/csrf');
const validate = require('../../middleware/validate');
const companyController = require('./company.controller');
const {
  updateCompanySchema,
  createCompanyUserSchema,
  updateCompanyUserSchema,
} = require('./company.validator');

const router = express.Router();

router.use(authenticate);

/**
 * @openapi
 * /companies/me:
 *   get:
 *     summary: Get authenticated user's company profile and roles
 *     tags: [Companies]
 *     responses:
 *       200:
 *         description: Company profile returned
 */
router.get('/me', authorize('company', 'read'), companyController.getMe);

router.patch(
  '/me',
  csrfProtection,
  authorize('company', 'update'),
  validate(updateCompanySchema),
  companyController.updateMe
);

router.get(
  '/users',
  authorize('users', 'read'),
  companyController.listUsers
);

router.post(
  '/users',
  csrfProtection,
  authorize('users', 'create'),
  validate(createCompanyUserSchema),
  companyController.createUser
);

router.patch(
  '/users/:id',
  csrfProtection,
  authorize('users', 'update'),
  validate(updateCompanyUserSchema),
  companyController.updateUser
);

module.exports = router;
