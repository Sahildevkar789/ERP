const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const env = require('../src/config/environment');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const { Company, User, Role, RefreshToken } = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Phase 12: Security Hardening & Input Sanitization Audit', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
  });

  beforeEach(async () => {
    await Promise.all([
      Company.deleteMany({}),
      User.deleteMany({}),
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

  it('sets Helmet security headers on API responses', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
  });

  it('neutralizes MongoDB NoSQL operator injection attempts in body and query', async () => {
    await request(app).post('/api/v1/auth/register').send({
      companyName: 'SecCorp',
      businessType: 'retail_shop',
      companyEmail: 'sec@corp.test',
      companyPhone: '+919876543210',
      adminName: 'Sec Admin',
      email: 'admin@seccorp.test',
      password: 'Password@123',
    });

    // Attempt $ne operator injection in login body
    const injRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: { $ne: '' },
        password: { $ne: '' },
      });
    expect(injRes.status).toBe(400);
  });

  it('rejects non-image uploads with disallowed MIME types', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: 'UploadSec',
      businessType: 'retail_shop',
      companyEmail: 'up@sec.test',
      companyPhone: '+919876543210',
      adminName: 'Up Admin',
      email: 'admin@uploadsec.test',
      password: 'Password@123',
    });
    const cookies = reg.headers['set-cookie'];
    const csrf = extractCookieValue(cookies, 'csrfToken');

    const badUpload = await request(app)
      .post('/api/v1/products/upload-image')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('image', Buffer.from('<script>alert(1)</script>'), {
        filename: 'xss.html',
        contentType: 'text/html',
      });

    expect(badUpload.status).toBe(400);
    expect(badUpload.body.message).toMatch(/Only JPEG, PNG, and WebP/i);
  });

  it('rejects MIME-spoofed files via magic-byte verification and serves valid uploads with nosniff + sandbox CSP', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: 'MagicSec',
      businessType: 'retail_shop',
      companyEmail: 'magic@sec.test',
      companyPhone: '+919876543210',
      adminName: 'Magic Admin',
      email: 'admin@magicsec.test',
      password: 'Password@123',
    });
    const cookies = reg.headers['set-cookie'];
    const csrf = extractCookieValue(cookies, 'csrfToken');

    // Spoofed PNG MIME with HTML body
    const spoofed = await request(app)
      .post('/api/v1/products/upload-image')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('image', Buffer.from('<script>alert(1)</script>'), {
        filename: 'spoof.png',
        contentType: 'image/png',
      });
    expect(spoofed.status).toBe(400);
    expect(spoofed.body.message).toMatch(/file signature/i);

    // Valid PNG magic bytes succeed and serve safely
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const goodUpload = await request(app)
      .post('/api/v1/products/upload-image')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('image', validPng, {
        filename: 'valid.png',
        contentType: 'image/png',
      });
    expect(goodUpload.status).toBe(201);
    const imageUrl = goodUpload.body.data.imageUrl;

    const fetched = await request(app).get(imageUrl);
    expect(fetched.status).toBe(200);
    expect(fetched.headers['x-content-type-options']).toBe('nosniff');
    expect(fetched.headers['content-security-policy']).toBe("default-src 'none'");

    const diskPath = path.resolve(__dirname, '../', imageUrl.replace(/^\//, ''));
    await fs.promises.unlink(diskPath).catch(() => {});
  });

  it('enforces CORS origin allowlist, CSRF on cookie mutations, and production env secret rules', async () => {
    const blockedCors = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://attacker.example.com');
    expect(blockedCors.status).toBe(403);
    expect(blockedCors.headers['access-control-allow-origin']).toBeUndefined();

    const allowedOrigin = env.CLIENT_URL.split(',')[0].trim();
    const okCors = await request(app)
      .get('/api/v1/health')
      .set('Origin', allowedOrigin);
    expect(okCors.status).toBe(200);
    expect(okCors.headers['access-control-allow-origin']).toBe(allowedOrigin);

    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: 'CsrfGuard',
      businessType: 'retail_shop',
      companyEmail: 'csrf@sec.test',
      companyPhone: '+919876543210',
      adminName: 'Csrf Admin',
      email: 'admin@csrfguard.test',
      password: 'Password@123',
    });
    const cookies = reg.headers['set-cookie'];

    const noCsrf = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', cookies)
      .send({ name: 'Sneaky Category' });
    expect(noCsrf.status).toBe(403);

    // Production env validator rejects default dev secrets or reused JWT secrets
    expect(() =>
      env.validateEnvironment({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb+srv://cluster.example/erp',
        JWT_ACCESS_SECRET: 'dev_access_secret_replace_in_production',
        JWT_REFRESH_SECRET: 'prod_refresh_secret_1234567890123456',
        AI_SERVICE_SECRET: 'prod_ai_secret_1234567890123456',
        PAYMENT_WEBHOOK_SECRET: 'prod_wh_secret_1234567890123456',
      })
    ).toThrow(/development default secrets/i);

    expect(() =>
      env.validateEnvironment({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb+srv://cluster.example/erp',
        JWT_ACCESS_SECRET: 'same_prod_secret_1234567890123456',
        JWT_REFRESH_SECRET: 'same_prod_secret_1234567890123456',
        AI_SERVICE_SECRET: 'prod_ai_secret_1234567890123456',
        PAYMENT_WEBHOOK_SECRET: 'prod_wh_secret_1234567890123456',
      })
    ).toThrow(/must be distinct/i);

    expect(() =>
      env.validateEnvironment({
        NODE_ENV: 'development',
        EMAIL_TRANSPORT: 'smtp',
        SMTP_HOST: '',
      })
    ).toThrow(/SMTP_HOST is required/i);
  });
});
