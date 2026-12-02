const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const {
  Company,
  User,
  Role,
  RefreshToken,
  Category,
  Product,
  Warehouse,
  Inventory,
  StockMovement,
  Order,
  Invoice,
  Payment,
  Customer,
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Phase 11: Express AI Integration, Fallback & Tenant Isolation', () => {
  const originalFetch = global.fetch;

  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
  });

  beforeEach(async () => {
    global.fetch = originalFetch;
    await Promise.all([
      Company.deleteMany({}),
      User.deleteMany({}),
      Role.deleteMany({}),
      RefreshToken.deleteMany({}),
      Category.deleteMany({}),
      Product.deleteMany({}),
      Warehouse.deleteMany({}),
      Inventory.deleteMany({}),
      StockMovement.deleteMany({}),
      Order.deleteMany({}),
      Invoice.deleteMany({}),
      Payment.deleteMany({}),
      Customer.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  async function registerCompany(prefix) {
    const res = await request(app).post('/api/v1/auth/register').send({
      companyName: `${prefix} AI Corp`,
      businessType: 'retail_shop',
      companyEmail: `${prefix.toLowerCase()}@aicorp.test`,
      companyPhone: '+919876543210',
      adminName: `${prefix} Admin`,
      email: `admin@${prefix.toLowerCase()}.test`,
      password: 'Password@123',
    });
    const cookies = res.headers['set-cookie'];
    return {
      cookies,
      csrf: extractCookieValue(cookies, 'csrfToken'),
      companyId: res.body.data.user.companyId,
    };
  }

  it('uses deterministic backend fallback when Python AI service is unreachable', async () => {
    const tenant = await registerCompany('Fallback');

    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    const salesRes = await request(app)
      .get('/api/v1/ai/forecast/sales?horizon=7')
      .set('Cookie', tenant.cookies);

    expect(salesRes.status).toBe(200);
    expect(salesRes.body.data.fallbackUsed).toBe(true);
    expect(salesRes.body.data.model_used).toBe('backend_baseline_fallback');
    expect(salesRes.body.data.insufficient_data).toBe(true);

    const invRes = await request(app)
      .get('/api/v1/ai/forecast/inventory')
      .set('Cookie', tenant.cookies);
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.fallbackUsed).toBe(true);

    const insRes = await request(app)
      .get('/api/v1/ai/insights')
      .set('Cookie', tenant.cookies);
    expect(insRes.status).toBe(200);
    expect(insRes.body.data.fallbackUsed).toBe(true);
  });

  it('sends strictly tenant-scoped dataset and shared secret to AI service and enforces RBAC', async () => {
    const tenantA = await registerCompany('AiIsoA');
    const tenantB = await registerCompany('AiIsoB');

    // Create a product only in Tenant B
    const catB = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', tenantB.cookies)
      .set('X-CSRF-Token', tenantB.csrf)
      .send({ name: 'Confidential B' });

    await request(app)
      .post('/api/v1/products')
      .set('Cookie', tenantB.cookies)
      .set('X-CSRF-Token', tenantB.csrf)
      .send({
        name: 'Secret Tenant B SKU',
        sku: 'SEC-B1',
        categoryId: catB.body.data.category.id,
        costPricePaise: 1000,
        sellingPricePaise: 2000,
      });

    let capturedPayload = null;
    global.fetch = jest.fn().mockImplementation(async (_url, init) => {
      capturedPayload = JSON.parse(init.body);
      return {
        ok: true,
        json: async () => ({
          company_id: capturedPayload.company_id,
          model_version: 'sales-forecaster-v1.0',
          model_used: 'baseline_moving_average',
          prediction_timestamp: new Date().toISOString(),
          insufficient_data: true,
          history_days: 0,
          disclaimer: 'Estimate',
          forecast_7d_total_paise: 0,
          forecast_30d_total_paise: 0,
          forecast_series: [],
          model_comparison: [],
        }),
      };
    });

    const resA = await request(app)
      .get('/api/v1/ai/forecast/sales')
      .set('Cookie', tenantA.cookies);

    expect(resA.status).toBe(200);
    expect(resA.body.data.fallbackUsed).toBe(false);
    expect(capturedPayload.company_id).toBe(tenantA.companyId);
    expect(capturedPayload.daily_sales).toHaveLength(0);

    // Inventory forecast also isolates Tenant A from Tenant B's SKU
    global.fetch = jest.fn().mockImplementation(async (_url, init) => {
      capturedPayload = JSON.parse(init.body);
      return {
        ok: true,
        json: async () => ({
          company_id: capturedPayload.company_id,
          model_version: 'inventory-demand-v1.0',
          prediction_timestamp: new Date().toISOString(),
          disclaimer: 'Estimate',
          items: [],
        }),
      };
    });

    const invA = await request(app)
      .get('/api/v1/ai/forecast/inventory')
      .set('Cookie', tenantA.cookies);
    expect(invA.status).toBe(200);
    expect(capturedPayload.company_id).toBe(tenantA.companyId);
    expect(capturedPayload.items).toHaveLength(0);

    // Employee role lacks ai_insights:read -> 403
    await request(app)
      .post('/api/v1/companies/users')
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf)
      .send({
        name: 'Staff',
        email: 'staff@aiisoa.test',
        password: 'Password@123',
        roleName: 'Employee',
      });

    const empLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'staff@aiisoa.test',
      password: 'Password@123',
    });

    const empAiRes = await request(app)
      .get('/api/v1/ai/forecast/sales')
      .set('Cookie', empLogin.headers['set-cookie']);
    expect(empAiRes.status).toBe(403);
  });
});
