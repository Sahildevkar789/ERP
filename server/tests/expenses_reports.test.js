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
  Expense,
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Phase 10: Expenses, Financial Reports & Dashboard Analytics', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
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
      Expense.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  it('tracks expenses, exports CSV, and calculates accurate sales, inventory, expense, and profit estimate reports from real DB records', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: 'ReportMetrics Ltd',
      businessType: 'supermarket',
      companyEmail: 'metrics@rep.test',
      companyPhone: '+919876543210',
      adminName: 'Metrics Admin',
      email: 'admin@metrics.test',
      password: 'Password@123',
    });
    const cookies = reg.headers['set-cookie'];
    const csrf = extractCookieValue(cookies, 'csrfToken');

    const cat = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Dairy' });

    const prod = await request(app)
      .post('/api/v1/products')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Ghee 1L',
        sku: 'GHEE-1L',
        categoryId: cat.body.data.category.id,
        costPricePaise: 40000,
        sellingPricePaise: 60000,
        taxRateBps: 0,
      });

    const wh = await request(app)
      .post('/api/v1/warehouses')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Central Store', code: 'WH-C1', type: 'store' });

    await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        productId: prod.body.data.product.id,
        warehouseId: wh.body.data.warehouse.id,
        type: 'opening_stock',
        quantity: 20,
        reason: 'Opening',
      });

    // Valid completed POS sale: 5 units @ 60000 = 300000 paise, discount 20000 -> net 280000 paise
    // COGS = 5 * 40000 = 200000 paise -> Gross profit = 80000 paise
    await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        warehouseId: wh.body.data.warehouse.id,
        discountTotalPaise: 20000,
        paymentMethod: 'cash',
        items: [{ productId: prod.body.data.product.id, quantity: 5 }],
      });

    // Unpaid order (should NOT count toward valid sales revenue!)
    await request(app)
      .post('/api/v1/orders')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        warehouseId: wh.body.data.warehouse.id,
        paidAmountPaise: 0,
        paymentVerified: false,
        items: [{ productId: prod.body.data.product.id, quantity: 2 }],
      });

    // Record expense: 30000 paise rent (approved)
    const expRes = await request(app)
      .post('/api/v1/expenses')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Store Electricity Bill',
        category: 'utilities',
        amountPaise: 30000,
        vendorName: 'City Power',
        status: 'approved',
      });
    expect(expRes.status).toBe(201);

    // Export expenses CSV
    const expCsvRes = await request(app)
      .get('/api/v1/expenses/export')
      .set('Cookie', cookies);
    expect(expCsvRes.status).toBe(200);
    expect(expCsvRes.text).toContain('Store Electricity Bill');

    // Profit estimate report
    const profitRes = await request(app)
      .get('/api/v1/reports/profit')
      .set('Cookie', cookies);
    expect(profitRes.status).toBe(200);
    expect(profitRes.body.data.summary.validOrderCount).toBe(1);
    expect(profitRes.body.data.summary.netSalesExTaxPaise).toBe(280000);
    expect(profitRes.body.data.summary.cogsPaise).toBe(200000);
    expect(profitRes.body.data.summary.grossProfitEstimatePaise).toBe(80000);
    expect(profitRes.body.data.summary.operatingExpensesPaise).toBe(30000);
    expect(profitRes.body.data.summary.operatingProfitEstimatePaise).toBe(50000);
    expect(profitRes.body.data.methodology.revenueBasis).toBeTruthy();

    // Sales report (weekly granularity)
    const salesReport = await request(app)
      .get('/api/v1/reports/sales?granularity=weekly')
      .set('Cookie', cookies);
    expect(salesReport.status).toBe(200);
    expect(salesReport.body.data.summary.totalRevenuePaise).toBe(280000);
    expect(salesReport.body.data.productPerformance).toHaveLength(1);

    // Inventory report: 15 units remaining * 40000 = 600000 paise cost valuation
    const invReport = await request(app)
      .get('/api/v1/reports/inventory')
      .set('Cookie', cookies);
    expect(invReport.status).toBe(200);
    expect(invReport.body.data.summary.totalUnits).toBe(15);
    expect(invReport.body.data.summary.totalCostValuationPaise).toBe(600000);

    // Dashboard granular endpoints
    const summaryRes = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Cookie', cookies);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.totalRevenuePaise).toBe(280000);
    expect(summaryRes.body.data.expenseTotalPaise).toBe(30000);
    expect(summaryRes.body.data.grossMarginEstimatePaise).toBe(80000);

    const chartRes = await request(app)
      .get('/api/v1/dashboard/sales-chart')
      .set('Cookie', cookies);
    expect(chartRes.status).toBe(200);
  });
});
