const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const {
  Company,
  User,
  Role,
  RefreshToken,
  Warehouse,
  Category,
  Product,
  Customer,
  Order,
  Invoice,
  Payment,
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Historical Sales CSV Import & Template', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
  });

  beforeEach(async () => {
    await Promise.all([
      Company.deleteMany({}),
      User.deleteMany({}),
      Role.deleteMany({}),
      RefreshToken.deleteMany({}),
      Warehouse.deleteMany({}),
      Category.deleteMany({}),
      Product.deleteMany({}),
      Customer.deleteMany({}),
      Order.deleteMany({}),
      Invoice.deleteMany({}),
      Payment.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  it('downloads sample CSV template and imports historical multi-year sports orders without touching live stock', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: 'Champion Sports Hub',
      businessType: 'retail_shop',
      companyEmail: 'sports@hub.test',
      companyPhone: '+919876543210',
      adminName: 'Coach Admin',
      email: 'coach@hub.test',
      password: 'Password@123',
    });

    const cookies = reg.headers['set-cookie'];
    const csrf = extractCookieValue(cookies, 'csrfToken');
    const companyId = reg.body.data.user.companyId;

    const tmpl = await request(app)
      .get('/api/v1/orders/import-template')
      .set('Cookie', cookies);
    expect(tmpl.status).toBe(200);
    expect(tmpl.text).toContain('orderDate,orderNumber,sku,productName');

    const csvPayload = [
      'orderDate,orderNumber,sku,productName,category,quantity,unitPrice,taxRatePercent,channel,paymentMethod,customerName',
      '2022-04-15,HIST-22-001,BAT-PRO,English Willow Bat,Cricket,2,5000,12,pos,upi,Rohan',
      '2022-04-15,HIST-22-001,BALL-01,Match Leather Ball,Cricket,3,500,12,pos,upi,Rohan',
      '2024-11-02,HIST-24-009,RUN-01,Marathon Running Shoes,Footwear,1,6000,12,ecommerce,card,Ananya',
      'invalid-date,HIST-BAD-1,BAD-SKU,Broken Row,Cricket,1,1000,0,pos,cash,Test',
    ].join('\n');

    const res = await request(app)
      .post('/api/v1/orders/import-history')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from(csvPayload), 'past-sales.csv');

    expect(res.status).toBe(200);
    expect(res.body.data.importedOrdersCount).toBe(2);
    expect(res.body.data.importedRowsCount).toBe(3);
    expect(res.body.data.createdProductsCount).toBe(3);
    expect(res.body.data.errorCount).toBe(1);

    const savedOrders = await Order.find({ companyId })
      .sort({ orderDate: 1 })
      .lean();
    expect(savedOrders.length).toBe(2);
    expect(savedOrders[0].orderNumber).toBe('HIST-22-001');
    expect(savedOrders[0].items.length).toBe(2);
    expect(savedOrders[0].stockDeducted).toBe(false);
    expect(savedOrders[0].grandTotalPaise).toBe(1288000); // (10000 + 1500) * 1.12 = 12880 INR = 1288000 paise
  });
});
