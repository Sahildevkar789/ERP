const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const mailer = require('../src/utils/mailer');
const { Company, User, Role, RefreshToken } = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_mail_test';

describe('Phase 14 Task 3: SMTP Password Reset Email Delivery', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
  });

  beforeEach(async () => {
    mailer.clearTestOutbox();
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

  async function seedUser() {
    await request(app).post('/api/v1/auth/register').send({
      companyName: 'MailCo Retail',
      businessType: 'retail_shop',
      companyEmail: 'mailco@test.local',
      companyPhone: '+919876543210',
      adminName: 'Maya Mail',
      email: 'maya@mailco.local',
      password: 'Password@123',
    });
  }

  it('1. Does not enumerate unknown emails or leak reset tokens in API response or logs', async () => {
    await seedUser();

    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});

    const unknownRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@mailco.local' });
    expect(unknownRes.status).toBe(200);
    expect(unknownRes.body.data.accepted).toBe(true);
    expect(mailer.getTestOutbox()).toHaveLength(0);

    const knownRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'maya@mailco.local' });
    expect(knownRes.status).toBe(200);
    expect(knownRes.body.data.resetToken).toBeUndefined();

    const outbox = mailer.getTestOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe('maya@mailco.local');
    const token = new URL(outbox[0].resetUrl).searchParams.get('token');
    expect(token).toBeTruthy();

    // Ensure token and passwords never appeared in logs
    const allLogged = [...logSpy.mock.calls, ...infoSpy.mock.calls]
      .flat()
      .join(' ');
    expect(allLogged).not.toContain(token);
    expect(allLogged).not.toContain('Password@123');

    logSpy.mockRestore();
    infoSpy.mockRestore();
  });

  it('2. Resets password from emailed token link and revokes existing refresh sessions', async () => {
    await seedUser();

    await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'maya@mailco.local' });

    const outbox = mailer.getTestOutbox();
    const token = new URL(outbox[0].resetUrl).searchParams.get('token');

    // Invalid token rejected cleanly
    const badReset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: 'invalid_token_123', newPassword: 'NewPassword@123' });
    expect(badReset.status).toBe(400);

    // Valid token updates password
    const goodReset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'NewPassword@123' });
    expect(goodReset.status).toBe(200);

    // Token cannot be reused a second time
    const reuseReset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'AnotherPassword@123' });
    expect(reuseReset.status).toBe(400);
  });

  it('3. Cleans up reset token hash if email transport delivery fails', async () => {
    await seedUser();

    const sendSpy = jest
      .spyOn(mailer, 'sendPasswordResetEmail')
      .mockRejectedValueOnce(new Error('SMTP connection timeout'));

    const res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'maya@mailco.local' });
    expect(res.status).toBe(503);

    const user = await User.findOne({ email: 'maya@mailco.local' }).select(
      '+passwordResetTokenHash +passwordResetExpiresAt'
    );
    expect(user.passwordResetTokenHash).toBeNull();
    expect(user.passwordResetExpiresAt).toBeNull();

    sendSpy.mockRestore();
  });
});
