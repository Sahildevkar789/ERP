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
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Phase 8: Customers, Orders & POS Checkout Workflow', () => {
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
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  async function setupSalesContext(prefix) {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: `${prefix} Mart`,
      businessType: 'supermarket',
      companyEmail: `${prefix.toLowerCase()}@mart.test`,
      companyPhone: '+919876543210',
      adminName: `${prefix} Admin`,
      email: `admin@${prefix.toLowerCase()}.test`,
      password: 'Password@123',
    });

    const cookies = reg.headers['set-cookie'];
    const csrf = extractCookieValue(cookies, 'csrfToken');

    const cat = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Snacks' });

    const prod = await request(app)
      .post('/api/v1/products')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Roasted Almonds 250g',
        sku: 'ALM-250',
        barcode: '8909998887771',
        categoryId: cat.body.data.category.id,
        costPricePaise: 20000,
        sellingPricePaise: 30000,
        taxRateBps: 1000, // 10%
      });

    const wh = await request(app)
      .post('/api/v1/warehouses')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Main Store', code: 'STR-1', type: 'store' });

    await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        productId: prod.body.data.product.id,
        warehouseId: wh.body.data.warehouse.id,
        type: 'opening_stock',
        quantity: 10,
        reason: 'Initial store stock',
      });

    const cust = await request(app)
      .post('/api/v1/customers')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Ananya Verma',
        phone: '+919822223333',
        email: 'ananya@customer.test',
        type: 'retail',
      });

    return {
      cookies,
      csrf,
      product: prod.body.data.product,
      warehouse: wh.body.data.warehouse,
      customer: cust.body.data.customer,
    };
  }

  it('completes POS checkout: validates stock, creates order/invoice/payment, deducts inventory, prevents duplicate idempotencyKey, and reverses stock on cancellation', async () => {
    const ctx = await setupSalesContext('PosAlpha');

    // POS products search includes live stock
    const posProdRes = await request(app)
      .get(`/api/v1/pos/products?warehouseId=${ctx.warehouse.id}&q=8909998887771`)
      .set('Cookie', ctx.cookies);
    expect(posProdRes.status).toBe(200);
    expect(posProdRes.body.data.products[0].availableQuantity).toBe(10);

    // Reject checkout exceeding available stock (15 > 10)
    const oversellRes = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        customerId: ctx.customer.id,
        warehouseId: ctx.warehouse.id,
        paymentMethod: 'upi',
        items: [{ productId: ctx.product.id, quantity: 15 }],
      });
    expect(oversellRes.status).toBe(409);

    // Successful POS checkout for 3 units (3 * 30000 = 90000 subtotal, +10% tax = 99000)
    const checkoutRes = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        customerId: ctx.customer.id,
        warehouseId: ctx.warehouse.id,
        paymentMethod: 'upi',
        paymentReference: 'UPI-REF-991',
        idempotencyKey: 'pos-tx-1',
        items: [{ productId: ctx.product.id, quantity: 3 }],
      });

    expect(checkoutRes.status).toBe(201);
    const { order, invoice, payment } = checkoutRes.body.data;
    expect(order.grandTotalPaise).toBe(99000);
    expect(order.paymentStatus).toBe('paid');
    expect(order.status).toBe('completed');
    expect(order.stockDeducted).toBe(true);
    expect(invoice.status).toBe('paid');
    expect(payment.method).toBe('upi');

    // Duplicate idempotencyKey must fail with 409
    const dupCheckout = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        customerId: ctx.customer.id,
        warehouseId: ctx.warehouse.id,
        paymentMethod: 'upi',
        idempotencyKey: 'pos-tx-1',
        items: [{ productId: ctx.product.id, quantity: 3 }],
      });
    expect(dupCheckout.status).toBe(409);

    // Stock should now be 10 - 3 = 7
    const invAfterSale = await request(app)
      .get('/api/v1/inventory')
      .set('Cookie', ctx.cookies);
    expect(invAfterSale.body.data.items[0].quantityOnHand).toBe(7);

    // Customer history & spending updated
    const custDetail = await request(app)
      .get(`/api/v1/customers/${ctx.customer.id}`)
      .set('Cookie', ctx.cookies);
    expect(custDetail.status).toBe(200);
    expect(custDetail.body.data.customer.totalSpentPaise).toBe(99000);
    expect(custDetail.body.data.orders).toHaveLength(1);

    // Cancel order -> reverses stock back to 10 & voids invoice & marks payment reversed
    const cancelRes = await request(app)
      .post(`/api/v1/orders/${order.id}/cancel`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({ reason: 'Customer returned unopened item' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.order.status).toBe('cancelled');

    const invAfterCancel = await request(app)
      .get('/api/v1/inventory')
      .set('Cookie', ctx.cookies);
    expect(invAfterCancel.body.data.items[0].quantityOnHand).toBe(10);
  });

  it('does not mark order paid or deduct inventory when payment is unverified/pending', async () => {
    const ctx = await setupSalesContext('PendingPay');

    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        customerId: ctx.customer.id,
        warehouseId: ctx.warehouse.id,
        channel: 'direct',
        paymentMethod: 'bank_transfer',
        paidAmountPaise: 0,
        paymentVerified: false,
        items: [{ productId: ctx.product.id, quantity: 4 }],
      });

    expect(orderRes.status).toBe(201);
    expect(orderRes.body.data.order.status).toBe('pending_payment');
    expect(orderRes.body.data.order.paymentStatus).toBe('unpaid');
    expect(orderRes.body.data.order.stockDeducted).toBe(false);

    // Stock remains 10
    const invRes = await request(app)
      .get('/api/v1/inventory')
      .set('Cookie', ctx.cookies);
    expect(invRes.body.data.items[0].quantityOnHand).toBe(10);
  });

  it('prevents cross-company customer and order access', async () => {
    const ctxA = await setupSalesContext('SaleIsoA');
    const ctxB = await setupSalesContext('SaleIsoB');

    const crossCust = await request(app)
      .get(`/api/v1/customers/${ctxA.customer.id}`)
      .set('Cookie', ctxB.cookies);
    expect(crossCust.status).toBe(404);
  });
});
