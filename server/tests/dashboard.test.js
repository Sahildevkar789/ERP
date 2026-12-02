const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const {
  Company,
  User,
  Role,
  RefreshToken,
  Notification,
  Product,
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Dashboard Overview & Notifications APIs', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
  });

  beforeEach(async () => {
    await Promise.all([
      Company.deleteMany({}),
      User.deleteMany({}),
      Role.deleteMany({}),
      RefreshToken.deleteMany({}),
      Notification.deleteMany({}),
      Product.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  it('returns zeroed real metrics and empty arrays for a fresh company', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: 'Dash Corp',
      businessType: 'retail_shop',
      companyEmail: 'dash@corp.test',
      companyPhone: '+919999999999',
      adminName: 'Dash Admin',
      email: 'admin@dash.test',
      password: 'Password@123',
    });

    const cookies = reg.headers['set-cookie'];
    const res = await request(app)
      .get('/api/v1/dashboard/overview?range=7d')
      .set('Cookie', cookies);

    expect(res.status).toBe(200);
    expect(res.body.data.kpis).toEqual({
      totalRevenuePaise: 0,
      totalOrders: 0,
      totalProducts: 0,
      totalCustomers: 0,
      lowStockItems: 0,
      pendingPurchases: 0,
    });
    expect(res.body.data.tables.recentOrders).toEqual([]);
    expect(res.body.data.tables.lowStockProducts).toEqual([]);
    expect(res.body.data.tables.recentStockMovements).toEqual([]);
  });

  it('isolates notifications and dashboard counts per company', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      companyName: 'Tenant A',
      businessType: 'retail_shop',
      companyEmail: 'a@corp.test',
      companyPhone: '+919999999991',
      adminName: 'Admin A',
      email: 'a@tenant.test',
      password: 'Password@123',
    });
    const cookiesA = regA.headers['set-cookie'];
    const csrfA = extractCookieValue(cookiesA, 'csrfToken');
    const companyAId = regA.body.data.user.companyId;

    const regB = await request(app).post('/api/v1/auth/register').send({
      companyName: 'Tenant B',
      businessType: 'retail_shop',
      companyEmail: 'b@corp.test',
      companyPhone: '+919999999992',
      adminName: 'Admin B',
      email: 'b@tenant.test',
      password: 'Password@123',
    });
    const companyBId = regB.body.data.user.companyId;

    const notifA = await Notification.create({
      companyId: companyAId,
      type: 'system',
      title: 'Welcome Tenant A',
      message: 'Workspace initialized',
    });

    await Notification.create({
      companyId: companyBId,
      type: 'system',
      title: 'Secret Tenant B Alert',
      message: 'Confidential',
    });

    const listRes = await request(app)
      .get('/api/v1/notifications')
      .set('Cookie', cookiesA);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.notifications).toHaveLength(1);
    expect(listRes.body.data.notifications[0].title).toBe('Welcome Tenant A');
    expect(listRes.body.data.unreadCount).toBe(1);

    const markReadRes = await request(app)
      .patch(`/api/v1/notifications/${notifA._id}/read`)
      .set('Cookie', cookiesA)
      .set('X-CSRF-Token', csrfA);

    expect(markReadRes.status).toBe(200);
    expect(markReadRes.body.data.notification.isRead).toBe(true);
  });
});
