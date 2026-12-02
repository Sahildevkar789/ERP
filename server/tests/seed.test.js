const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const { seedDemoData, DEMO_COMPANY_SLUG } = require('../src/scripts/seedDemo');
const {
  Company,
  User,
  Category,
  Product,
  Warehouse,
  Inventory,
  Supplier,
  Purchase,
  Customer,
  Order,
  Invoice,
  Payment,
  Expense,
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_seed_test';

describe('Controlled Demo Seed Script', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
    if (mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  it('1. Seeds isolated demo tenant records and allows demo admin login', async () => {
    const summary = await seedDemoData();

    expect(summary.companyName).toBe('[DEMO] RetailFlow Flagship Store');
    expect(summary.adminEmail).toBe('admin@demo.retailflow.local');

    const demoCompany = await Company.findOne({ slug: DEMO_COMPANY_SLUG }).lean();
    expect(demoCompany).toBeTruthy();

    const [users, categories, products, warehouses, suppliers, purchases, customers, orders, invoices, payments, expenses] =
      await Promise.all([
        User.countDocuments({ companyId: demoCompany._id }),
        Category.countDocuments({ companyId: demoCompany._id }),
        Product.countDocuments({ companyId: demoCompany._id }),
        Warehouse.countDocuments({ companyId: demoCompany._id }),
        Supplier.countDocuments({ companyId: demoCompany._id }),
        Purchase.countDocuments({ companyId: demoCompany._id }),
        Customer.countDocuments({ companyId: demoCompany._id }),
        Order.countDocuments({ companyId: demoCompany._id }),
        Invoice.countDocuments({ companyId: demoCompany._id }),
        Payment.countDocuments({ companyId: demoCompany._id }),
        Expense.countDocuments({ companyId: demoCompany._id }),
      ]);

    expect(users).toBe(3);
    expect(categories).toBe(4);
    expect(products).toBe(5);
    expect(warehouses).toBe(2);
    expect(suppliers).toBe(2);
    expect(purchases).toBe(1);
    expect(customers).toBe(3);
    expect(orders).toBeGreaterThanOrEqual(18);
    expect(invoices).toBe(orders);
    expect(payments).toBe(orders);
    expect(expenses).toBe(2);

    const inventoryCount = await Inventory.countDocuments({ companyId: demoCompany._id });
    expect(inventoryCount).toBeGreaterThanOrEqual(5);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@demo.retailflow.local',
      password: process.env.DEMO_USER_PASSWORD || 'Demo@12345',
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.email).toBe('admin@demo.retailflow.local');
  });

  it('2. Runs idempotently and never touches unrelated customer company data', async () => {
    const registerRes = await request(app).post('/api/v1/auth/register').send({
      companyName: 'Real Customer Retail Co',
      businessType: 'retail_shop',
      companyEmail: 'owner@realcustomer.test',
      companyPhone: '+919811112222',
      adminName: 'Real Owner',
      email: 'owner@realcustomer.test',
      password: 'Password@123',
    });
    expect(registerRes.status).toBe(201);
    const realCompanyId =
      registerRes.body.data.user.companyId ||
      registerRes.body.data.user.company?.id ||
      registerRes.body.data.user.company?._id;

    // Run seed a second time
    await seedDemoData();

    const demoCompanies = await Company.countDocuments({ slug: DEMO_COMPANY_SLUG });
    expect(demoCompanies).toBe(1);

    const realCompanyStillExists = await Company.findById(realCompanyId).lean();
    expect(realCompanyStillExists).toBeTruthy();
    expect(realCompanyStillExists.name).toBe('Real Customer Retail Co');

    const realUsers = await User.countDocuments({ companyId: realCompanyId });
    expect(realUsers).toBe(1);
  });
});
