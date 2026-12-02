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
  Customer,
  Order,
  Invoice,
  Payment,
  MarketingCampaign,
  MarketingAttribution,
  BusinessEvent,
  ForecastRun,
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_growth_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Phase 16: RetailFlow Growth Intelligence Module', () => {
  jest.setTimeout(20000);

  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
    if (mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await Promise.all([
      MarketingCampaign.syncIndexes(),
      MarketingAttribution.syncIndexes(),
      Order.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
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
      Customer.deleteMany({}),
      Order.deleteMany({}),
      Invoice.deleteMany({}),
      Payment.deleteMany({}),
      MarketingCampaign.deleteMany({}),
      MarketingAttribution.deleteMany({}),
      BusinessEvent.deleteMany({}),
      ForecastRun.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  async function seedTenant(prefix) {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: `${prefix} Retail`,
      businessType: 'retail_shop',
      companyEmail: `${prefix.toLowerCase()}@growth.test`,
      companyPhone: '+919876543210',
      adminName: `${prefix} Admin`,
      email: `admin@${prefix.toLowerCase()}.growth.test`,
      password: 'Password@123',
    });
    const cookies = reg.headers['set-cookie'];
    const csrf = extractCookieValue(cookies, 'csrfToken');
    const companyId = reg.body.data.user.companyId;

    const cat = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Beverages' });

    const prod = await request(app)
      .post('/api/v1/products')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Summer Cold Brew',
        sku: `${prefix}-CB-01`,
        categoryId: cat.body.data.category.id,
        costPricePaise: 10000,
        sellingPricePaise: 20000,
        taxRateBps: 0,
      });

    const wh = await request(app)
      .post('/api/v1/warehouses')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Central Hub', code: `${prefix}-HUB`, type: 'main' });

    await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        productId: prod.body.data.product.id,
        warehouseId: wh.body.data.warehouse.id,
        type: 'opening_stock',
        quantity: 50,
        reason: 'Opening',
      });

    const cust = await request(app)
      .post('/api/v1/customers')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Returning Buyer', phone: '+919800112233' });

    return {
      cookies,
      csrf,
      companyId,
      category: cat.body.data.category,
      product: prod.body.data.product,
      warehouse: wh.body.data.warehouse,
      customer: cust.body.data.customer,
    };
  }

  it('1. Aggregates sales intelligence accurately, respects date filters, and excludes cancelled, refunded, and test orders', async () => {
    const ctx = await seedTenant('GrowthAlpha');

    // Valid POS sale 1 (2 units = 40000 paise)
    const sale1 = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        customerId: ctx.customer.id,
        warehouseId: ctx.warehouse.id,
        items: [{ productId: ctx.product.id, quantity: 2 }],
        paymentMethod: 'upi',
      });
    expect(sale1.status).toBe(201);

    // Returning purchase by same customer (1 unit = 20000 paise)
    const sale2 = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        customerId: ctx.customer.id,
        warehouseId: ctx.warehouse.id,
        items: [{ productId: ctx.product.id, quantity: 1 }],
        paymentMethod: 'cash',
      });
    expect(sale2.status).toBe(201);

    // Test order MUST be excluded from valid revenue
    const testSale = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        customerId: ctx.customer.id,
        warehouseId: ctx.warehouse.id,
        items: [{ productId: ctx.product.id, quantity: 3 }],
        paymentMethod: 'cash',
        isTest: true,
      });
    expect(testSale.status).toBe(201);

    // Cancelled order MUST be excluded
    const toCancel = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        warehouseId: ctx.warehouse.id,
        items: [{ productId: ctx.product.id, quantity: 2 }],
        paymentMethod: 'cash',
      });
    await request(app)
      .post(`/api/v1/orders/${toCancel.body.data.order.id}/cancel`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({ reason: 'Voided' });

    // Fully refunded order MUST be excluded
    const toRefund = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        warehouseId: ctx.warehouse.id,
        items: [{ productId: ctx.product.id, quantity: 1 }],
        paymentMethod: 'upi',
      });
    await request(app)
      .post('/api/v1/payments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        orderId: toRefund.body.data.order.id,
        amountPaise: 20000,
        method: 'upi',
        type: 'refund',
      });

    // Insert a historical order 45 days ago for customer -> counts as pre-existing so current customer becomes returning
    await Order.updateOne(
      { _id: sale1.body.data.order.id },
      { $set: { orderDate: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000) } }
    );

    const trends30 = await request(app)
      .get('/api/v1/growth/sales-trends?range=30d')
      .set('Cookie', ctx.cookies);
    expect(trends30.status).toBe(200);
    // Only sale2 (20000) is inside 30d window; testSale, cancelled, and refunded are excluded
    expect(trends30.body.data.kpis.totalSalesPaise).toBe(20000);
    expect(trends30.body.data.kpis.orderCount).toBe(1);
    expect(trends30.body.data.kpis.returningCustomers).toBe(1);
    expect(trends30.body.data.kpis.revenueGrowthPercent).toBe(-50); // 20000 vs 40000 prev 30d

    const trends90 = await request(app)
      .get('/api/v1/growth/sales-trends?range=90d')
      .set('Cookie', ctx.cookies);
    expect(trends90.status).toBe(200);
    expect(trends90.body.data.kpis.totalSalesPaise).toBe(60000);
    expect(trends90.body.data.kpis.orderCount).toBe(2);
    expect(trends90.body.data.salesByCategory[0].categoryName).toBe('Beverages');
    expect(trends90.body.data.salesByWarehouse[0].warehouseName).toBe('Central Hub');

    const badDate = await request(app)
      .get('/api/v1/growth/sales-trends?range=custom&from=2026-05-10&to=2026-05-01')
      .set('Cookie', ctx.cookies);
    expect(badDate.status).toBe(400);
  });

  it('2. Supports campaign creation, manual KPIs with zero-denominator safety, ROAS, UTM order attribution, and tenant isolation', async () => {
    const alpha = await seedTenant('CampAlpha');
    const beta = await seedTenant('CampBeta');

    const campRes = await request(app)
      .post('/api/v1/growth/campaigns')
      .set('Cookie', alpha.cookies)
      .set('X-CSRF-Token', alpha.csrf)
      .send({
        name: 'Monsoon Mega Promo',
        objective: 'Boost cold brew conversions',
        channel: 'Instagram',
        startDate: '2026-06-01T00:00:00Z',
        endDate: '2026-06-30T23:59:59Z',
        budgetPaise: 500000,
        targetAudience: 'Tier-1 shoppers',
        promotionDetails: '10% off packs',
        utmCampaign: 'monsoon_mega_26',
        status: 'active',
      });
    expect(campRes.status).toBe(201);
    const campId = campRes.body.data.campaign.id;

    // Duplicate UTM slug rejected within company
    const dupCamp = await request(app)
      .post('/api/v1/growth/campaigns')
      .set('Cookie', alpha.cookies)
      .set('X-CSRF-Token', alpha.csrf)
      .send({
        name: 'Duplicate UTM',
        objective: 'Test',
        channel: 'Email',
        startDate: '2026-06-01T00:00:00Z',
        endDate: '2026-06-30T23:59:59Z',
        budgetPaise: 10000,
        utmCampaign: 'monsoon_mega_26',
      });
    expect(dupCamp.status).toBe(409);

    // Zero denominators -> CTR, Conversion Rate, CPC, CPA, ROAS safely null (not NaN/Infinity)
    const zeroPerf = await request(app)
      .get(`/api/v1/growth/campaigns/${campId}/performance`)
      .set('Cookie', alpha.cookies);
    expect(zeroPerf.status).toBe(200);
    expect(zeroPerf.body.data.campaign.metrics.ctrPercent).toBeNull();
    expect(zeroPerf.body.data.campaign.metrics.roas).toBeNull();

    // Enter manual metrics: 1000 impressions, 50 clicks, spend 100000 paise, manual orders 1, manual rev 200000 paise
    const manualRes = await request(app)
      .post(`/api/v1/growth/campaigns/${campId}/performance`)
      .set('Cookie', alpha.cookies)
      .set('X-CSRF-Token', alpha.csrf)
      .send({
        impressions: 1000,
        clicks: 50,
        websiteVisitors: 45,
        leads: 5,
        ordersCount: 1,
        attributedRevenuePaise: 200000,
        spendPaise: 100000,
      });
    expect(manualRes.status).toBe(201);

    // Place a valid UTM-tagged checkout order (2 units = 40000 paise) AND a cancelled UTM order (must be excluded)
    const utmValidOrder = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', alpha.cookies)
      .set('X-CSRF-Token', alpha.csrf)
      .send({
        warehouseId: alpha.warehouse.id,
        items: [{ productId: alpha.product.id, quantity: 2 }],
        paymentMethod: 'upi',
        utmCampaign: 'monsoon_mega_26',
        utmSource: 'instagram',
        utmMedium: 'paid_social',
      });
    expect(utmValidOrder.status).toBe(201);

    const utmCancelled = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', alpha.cookies)
      .set('X-CSRF-Token', alpha.csrf)
      .send({
        warehouseId: alpha.warehouse.id,
        items: [{ productId: alpha.product.id, quantity: 3 }],
        paymentMethod: 'cash',
        utmCampaign: 'monsoon_mega_26',
      });
    await request(app)
      .post(`/api/v1/orders/${utmCancelled.body.data.order.id}/cancel`)
      .set('Cookie', alpha.cookies)
      .set('X-CSRF-Token', alpha.csrf)
      .send({ reason: 'Canceled' });

    const perfRes = await request(app)
      .get(`/api/v1/growth/campaigns/${campId}/performance`)
      .set('Cookie', alpha.cookies);
    expect(perfRes.status).toBe(200);
    const metrics = perfRes.body.data.campaign.metrics;
    expect(metrics.impressions).toBe(1000);
    expect(metrics.clicks).toBe(50);
    expect(metrics.ctrPercent).toBe(5); // 50 / 1000 * 100
    expect(metrics.ordersCount).toBe(2); // 1 manual + 1 valid UTM (cancelled excluded)
    expect(metrics.conversionRatePercent).toBe(4); // 2 / 50 * 100
    expect(metrics.cpcPaise).toBe(2000); // 100000 / 50
    expect(metrics.cpaPaise).toBe(50000); // 100000 / 2
    expect(metrics.attributedRevenuePaise).toBe(240000); // 200000 manual + 40000 valid UTM
    expect(metrics.roas).toBe(2.4); // 240000 / 100000

    // Tenant isolation: Company Beta cannot read Alpha's campaign or sales
    const crossCamp = await request(app)
      .get(`/api/v1/growth/campaigns/${campId}/performance`)
      .set('Cookie', beta.cookies);
    expect(crossCamp.status).toBe(404);

    const betaOverview = await request(app)
      .get('/api/v1/growth/overview')
      .set('Cookie', beta.cookies);
    expect(betaOverview.status).toBe(200);
    expect(betaOverview.body.data.sales.kpis.totalSalesPaise).toBe(0);
    expect(betaOverview.body.data.marketingSummary.campaignCount).toBe(0);
  });

  it('3. Supports editable festival calendar, seasonal patterns, validated forecast horizons, evidence-backed AI recommendations, and honest integrations', async () => {
    const ctx = await seedTenant('SeasonCorp');

    // Default events seeded on seasonal-analysis
    const seasonalRes = await request(app)
      .get('/api/v1/growth/seasonal-analysis')
      .set('Cookie', ctx.cookies);
    expect(seasonalRes.status).toBe(200);
    expect(seasonalRes.body.data.events.length).toBeGreaterThanOrEqual(8);
    expect(seasonalRes.body.data.seasons).toHaveLength(3);

    // Create custom regional event & edit it
    const evCreate = await request(app)
      .post('/api/v1/growth/events')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        name: 'Ganesh Chaturthi Regional Fair',
        eventType: 'regional_holiday',
        seasonTag: 'regional',
        startDate: new Date(Date.now() + 5 * 86400000).toISOString(),
        endDate: new Date(Date.now() + 12 * 86400000).toISOString(),
        expectedLiftPercent: 30,
      });
    expect(evCreate.status).toBe(201);

    const evPatch = await request(app)
      .patch(`/api/v1/growth/events/${evCreate.body.data.event.id}`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({ expectedLiftPercent: 35 });
    expect(evPatch.status).toBe(200);
    expect(evPatch.body.data.event.expectedLiftPercent).toBe(35);

    // Invalid horizon rejected
    const badHorizon = await request(app)
      .get('/api/v1/growth/forecast/sales?horizon=45')
      .set('Cookie', ctx.cookies);
    expect(badHorizon.status).toBe(400);

    // Valid 90d forecast (handles AI offline fallback or live service transparently)
    const fc90 = await request(app)
      .get('/api/v1/growth/forecast/sales?horizon=90')
      .set('Cookie', ctx.cookies);
    expect(fc90.status).toBe(200);
    expect(fc90.body.data.horizon_days).toBe(90);
    expect(fc90.body.data.insufficient_data).toBe(true);

    const prodFc = await request(app)
      .get('/api/v1/growth/forecast/products')
      .set('Cookie', ctx.cookies);
    expect(prodFc.status).toBe(200);
    expect(prodFc.body.data.autoPurchaseOrdersEnabled).toBe(false);

    // Create a high-click / 0-conversion campaign and verify evidence-backed AI recommendation emits
    const camp = await request(app)
      .post('/api/v1/growth/campaigns')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        name: 'Summer Funnel Ad',
        objective: 'Traffic',
        channel: 'Google Ads',
        startDate: '2026-05-01T00:00:00Z',
        endDate: '2026-05-30T00:00:00Z',
        budgetPaise: 200000,
        utmCampaign: 'summer_funnel_ad',
      });
    await request(app)
      .post(`/api/v1/growth/campaigns/${camp.body.data.campaign.id}/performance`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        impressions: 5000,
        clicks: 120,
        ordersCount: 0,
        attributedRevenuePaise: 0,
        spendPaise: 80000,
      });

    const recsRes = await request(app)
      .get('/api/v1/growth/recommendations')
      .set('Cookie', ctx.cookies);
    expect(recsRes.status).toBe(200);
    const highClickRec = recsRes.body.data.recommendations.find((r) =>
      r.title.includes('Summer Funnel Ad')
    );
    expect(highClickRec).toBeTruthy();
    expect(highClickRec.evidence).toBeTruthy();
    expect(highClickRec.relevantPeriod).toBeTruthy();
    expect(highClickRec.confidenceOrLimitation).toBeTruthy();
    expect(highClickRec.suggestedAction).toBeTruthy();

    // External integrations report honest disconnected state when API credentials aren't configured
    const intRes = await request(app)
      .get('/api/v1/growth/integrations')
      .set('Cookie', ctx.cookies);
    expect(intRes.status).toBe(200);
    expect(intRes.body.data.connectors).toHaveLength(4);
    expect(intRes.body.data.connectors.every((c) => c.connected === false)).toBe(true);

    // CSV exports
    const csvSales = await request(app)
      .get('/api/v1/growth/sales-trends/export')
      .set('Cookie', ctx.cookies);
    expect(csvSales.status).toBe(200);
    expect(csvSales.headers['content-type']).toMatch(/text\/csv/);
  });
});
