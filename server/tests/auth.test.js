const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const env = require('../src/config/environment');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const { getTestOutbox, clearTestOutbox } = require('../src/utils/mailer');
const { User, Company, Role, RefreshToken } = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  if (!match) return null;
  return match.split(';')[0].slice(prefix.length);
}

describe('Authentication, RBAC & Multi-Tenant Company Isolation', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Company.deleteMany({}),
      Role.deleteMany({}),
      RefreshToken.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  async function registerCompany(overrides = {}) {
    const payload = {
      companyName: 'Alpha Retail Pvt Ltd',
      businessType: 'retail_shop',
      companyEmail: 'hello@alpharetail.test',
      companyPhone: '+919876543210',
      adminName: 'Alice Admin',
      email: 'alice@alpharetail.test',
      password: 'Password@123',
      ...overrides,
    };

    const res = await request(app).post('/api/v1/auth/register').send(payload);
    return res;
  }

  it('1. Registers a company and admin user with HttpOnly cookies and no leaked secrets', async () => {
    const res = await registerCompany();

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('alice@alpharetail.test');
    expect(res.body.data.user.role.name).toBe('Company Admin');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.refreshToken).toBeUndefined();

    const cookies = res.headers['set-cookie'];
    expect(extractCookieValue(cookies, 'accessToken')).toBeTruthy();
    expect(extractCookieValue(cookies, 'refreshToken')).toBeTruthy();
    expect(extractCookieValue(cookies, 'csrfToken')).toBeTruthy();

    const accessCookieHeader = cookies.find((c) => c.startsWith('accessToken='));
    expect(accessCookieHeader).toMatch(/HttpOnly/i);
  });

  it('2. Prevents duplicate email registration', async () => {
    await registerCompany();

    const dupUserRes = await registerCompany({
      companyName: 'Alpha Two',
      companyEmail: 'hello2@alpharetail.test',
      email: 'alice@alpharetail.test',
    });
    expect(dupUserRes.status).toBe(409);

    const dupCompanyRes = await registerCompany({
      companyName: 'Alpha Duplicate',
      companyEmail: 'hello@alpharetail.test',
      email: 'bob@alpharetail.test',
    });
    expect(dupCompanyRes.status).toBe(409);
  });

  it('3. Logs in successfully and fetches current profile via HttpOnly cookie', async () => {
    await registerCompany();

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@alpharetail.test',
      password: 'Password@123',
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.email).toBe('alice@alpharetail.test');

    const cookies = loginRes.headers['set-cookie'];
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', cookies);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('alice@alpharetail.test');
    expect(meRes.body.data.user.company.name).toBe('Alpha Retail Pvt Ltd');
  });

  it('4. Rejects invalid password with 401', async () => {
    await registerCompany();

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@alpharetail.test',
      password: 'WrongPassword!99',
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('5. Rejects expired access token with 401', async () => {
    const regRes = await registerCompany();
    const userId = regRes.body.data.user.id;
    const companyId = regRes.body.data.user.companyId;

    const expiredToken = jwt.sign(
      { sub: userId, companyId, role: 'Company Admin' },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '-10s' }
    );

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', [`accessToken=${expiredToken}`]);

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/expired/i);
  });

  it('6. Rotates refresh tokens and revokes refresh token on logout', async () => {
    const regRes = await registerCompany();
    const cookies1 = regRes.headers['set-cookie'];
    const csrf1 = extractCookieValue(cookies1, 'csrfToken');
    const refresh1 = extractCookieValue(cookies1, 'refreshToken');

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies1)
      .set('X-CSRF-Token', csrf1);

    expect(refreshRes.status).toBe(200);
    const cookies2 = refreshRes.headers['set-cookie'];
    const csrf2 = extractCookieValue(cookies2, 'csrfToken');
    const refresh2 = extractCookieValue(cookies2, 'refreshToken');
    expect(refresh2).toBeTruthy();
    expect(refresh2).not.toBe(refresh1);

    // Logout using rotated cookies
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookies2)
      .set('X-CSRF-Token', csrf2);

    expect(logoutRes.status).toBe(200);

    // Reusing the revoked refresh token must fail
    const postLogoutRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refreshToken=${refresh2}`, `csrfToken=${csrf2}`])
      .set('X-CSRF-Token', csrf2);

    expect(postLogoutRefresh.status).toBe(401);
  });

  it('7. Blocks unauthenticated access and enforces CSRF on cookie-authenticated mutations', async () => {
    const unauthRes = await request(app).get('/api/v1/companies/me');
    expect(unauthRes.status).toBe(401);

    const regRes = await registerCompany();
    const cookies = regRes.headers['set-cookie'];

    // Missing X-CSRF-Token header when authenticating with cookies
    const noCsrfRes = await request(app)
      .patch('/api/v1/companies/me')
      .set('Cookie', cookies)
      .send({ name: 'Alpha Updated' });

    expect(noCsrfRes.status).toBe(403);
    expect(noCsrfRes.body.message).toMatch(/CSRF/i);
  });

  it('8. Enforces strict tenant isolation so Company A cannot access or modify Company B records', async () => {
    const regA = await registerCompany({
      companyName: 'Company Alpha',
      companyEmail: 'alpha@corp.test',
      adminName: 'Admin Alpha',
      email: 'admin@alpha.test',
    });
    const cookiesA = regA.headers['set-cookie'];
    const csrfA = extractCookieValue(cookiesA, 'csrfToken');

    const regB = await registerCompany({
      companyName: 'Company Beta',
      companyEmail: 'beta@corp.test',
      adminName: 'Admin Beta',
      email: 'admin@beta.test',
    });
    const cookiesB = regB.headers['set-cookie'];
    const csrfB = extractCookieValue(cookiesB, 'csrfToken');
    const betaAdminId = regB.body.data.user.id;
    const betaCompanyId = regB.body.data.user.companyId;

    // Create an additional user in Company B
    const createBetaUserRes = await request(app)
      .post('/api/v1/companies/users')
      .set('Cookie', cookiesB)
      .set('X-CSRF-Token', csrfB)
      .send({
        name: 'Beta Staff',
        email: 'staff@beta.test',
        password: 'Password@123',
        roleName: 'Employee',
      });
    expect(createBetaUserRes.status).toBe(201);
    const betaStaffId = createBetaUserRes.body.data.user.id;

    // Company A lists users: must NOT see Company B users
    const listARes = await request(app)
      .get('/api/v1/companies/users')
      .set('Cookie', cookiesA);
    expect(listARes.status).toBe(200);
    const listedEmailsA = listARes.body.data.users.map((u) => u.email);
    expect(listedEmailsA).toContain('admin@alpha.test');
    expect(listedEmailsA).not.toContain('admin@beta.test');
    expect(listedEmailsA).not.toContain('staff@beta.test');

    // Company A tries to update Company B user: must fail with 404
    const crossUpdateRes = await request(app)
      .patch(`/api/v1/companies/users/${betaStaffId}`)
      .set('Cookie', cookiesA)
      .set('X-CSRF-Token', csrfA)
      .send({ name: 'Hijacked' });
    expect(crossUpdateRes.status).toBe(404);

    // Company A tries to pass Company B's companyId while creating a user: must be ignored/isolated to Company A
    const createInARes = await request(app)
      .post('/api/v1/companies/users')
      .set('Cookie', cookiesA)
      .set('X-CSRF-Token', csrfA)
      .send({
        companyId: betaCompanyId,
        name: 'Alpha Staff',
        email: 'staff@alpha.test',
        password: 'Password@123',
        roleName: 'Employee',
      });
    expect(createInARes.status).toBe(201);
    expect(createInARes.body.data.user.companyId).toBe(
      regA.body.data.user.companyId
    );
    expect(createInARes.body.data.user.companyId).not.toBe(betaCompanyId);

    // Company A cannot update Company B admin
    const crossAdminUpdate = await request(app)
      .patch(`/api/v1/companies/users/${betaAdminId}`)
      .set('Cookie', cookiesA)
      .set('X-CSRF-Token', csrfA)
      .send({ status: 'inactive' });
    expect(crossAdminUpdate.status).toBe(404);
  });

  it('9. Enforces RBAC permissions on company and user management routes', async () => {
    const regRes = await registerCompany();
    const adminCookies = regRes.headers['set-cookie'];
    const adminCsrf = extractCookieValue(adminCookies, 'csrfToken');

    // Admin creates an Employee user
    const createEmpRes = await request(app)
      .post('/api/v1/companies/users')
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'Regular Employee',
        email: 'employee@alpharetail.test',
        password: 'Password@123',
        roleName: 'Employee',
      });
    expect(createEmpRes.status).toBe(201);

    // Employee logs in
    const empLoginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'employee@alpharetail.test',
      password: 'Password@123',
    });
    expect(empLoginRes.status).toBe(200);
    const empCookies = empLoginRes.headers['set-cookie'];
    const empCsrf = extractCookieValue(empCookies, 'csrfToken');

    // Employee CAN read company profile (company:read)
    const empGetCompany = await request(app)
      .get('/api/v1/companies/me')
      .set('Cookie', empCookies);
    expect(empGetCompany.status).toBe(200);

    // Employee CANNOT update company profile (missing company:update)
    const empUpdateCompany = await request(app)
      .patch('/api/v1/companies/me')
      .set('Cookie', empCookies)
      .set('X-CSRF-Token', empCsrf)
      .send({ name: 'Unauthorized Rename' });
    expect(empUpdateCompany.status).toBe(403);

    // Employee CANNOT create users (missing users:create)
    const empCreateUser = await request(app)
      .post('/api/v1/companies/users')
      .set('Cookie', empCookies)
      .set('X-CSRF-Token', empCsrf)
      .send({
        name: 'Shadow User',
        email: 'shadow@alpharetail.test',
        password: 'Password@123',
        roleName: 'Employee',
      });
    expect(empCreateUser.status).toBe(403);
  });

  it('10. Supports forgot password, reset password, and change password flows via email delivery without leaking tokens in HTTP responses', async () => {
    clearTestOutbox();
    await registerCompany();

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'alice@alpharetail.test' });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.data.accepted).toBe(true);
    expect(forgotRes.body.data.resetToken).toBeUndefined();

    const outbox = getTestOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe('alice@alpharetail.test');
    const resetToken = new URL(outbox[0].resetUrl).searchParams.get('token');
    expect(resetToken).toBeTruthy();

    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({
        token: resetToken,
        newPassword: 'NewPassword@456',
      });
    expect(resetRes.status).toBe(200);

    // Old password fails
    const oldLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@alpharetail.test',
      password: 'Password@123',
    });
    expect(oldLogin.status).toBe(401);

    // New password succeeds
    const newLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@alpharetail.test',
      password: 'NewPassword@456',
    });
    expect(newLogin.status).toBe(200);

    const cookies = newLogin.headers['set-cookie'];
    const csrf = extractCookieValue(cookies, 'csrfToken');

    // Change password
    const changeRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        currentPassword: 'NewPassword@456',
        newPassword: 'FinalPassword@789',
      });
    expect(changeRes.status).toBe(200);

    const finalLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@alpharetail.test',
      password: 'FinalPassword@789',
    });
    expect(finalLogin.status).toBe(200);
  });
});
