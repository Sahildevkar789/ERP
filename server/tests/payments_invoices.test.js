const crypto = require('crypto');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const env = require('../src/config/environment');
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

describe('Phase 9: Payments, Webhooks, Refunds & Invoice PDF Generation', () => {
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

  async function setupOrderContext(prefix) {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: `${prefix} Retail`,
      businessType: 'retail_shop',
      companyEmail: `${prefix.toLowerCase()}@pay.test`,
      companyPhone: '+919876543210',
      gstin: '27ABCDE1234F1Z5',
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
      .send({ name: 'Apparel' });

    const prod = await request(app)
      .post('/api/v1/products')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Cotton Kurta',
        sku: 'KURTA-01',
        categoryId: cat.body.data.category.id,
        costPricePaise: 50000,
        sellingPricePaise: 100000,
        taxRateBps: 0,
      });

    const wh = await request(app)
      .post('/api/v1/warehouses')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Flagship Store', code: 'STR-MAIN', type: 'store' });

    await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        productId: prod.body.data.product.id,
        warehouseId: wh.body.data.warehouse.id,
        type: 'opening_stock',
        quantity: 20,
        reason: 'Opening stock',
      });

    const cust = await request(app)
      .post('/api/v1/customers')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Rohan Kapoor', phone: '+919800001111' });

    // Create unpaid order for 2 units = 200000 paise
    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        customerId: cust.body.data.customer.id,
        warehouseId: wh.body.data.warehouse.id,
        paidAmountPaise: 0,
        paymentVerified: false,
        items: [{ productId: prod.body.data.product.id, quantity: 2 }],
      });

    return {
      cookies,
      csrf,
      companyId: reg.body.data.user.companyId,
      order: orderRes.body.data.order,
      invoice: orderRes.body.data.invoice,
    };
  }

  it('supports partial payments, multiple payments, duplicate prevention, separate refund transactions, and PDF invoice generation', async () => {
    const ctx = await setupOrderContext('PayAlpha');

    // Partial payment 1: 80,000 paise cash
    const pay1 = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        orderId: ctx.order.id,
        amountPaise: 80000,
        method: 'cash',
        idempotencyKey: 'pay-part-1',
      });
    expect(pay1.status).toBe(201);
    expect(pay1.body.data.payment.status).toBe('completed');

    // Duplicate idempotencyKey fails with 409
    const dupPay = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        orderId: ctx.order.id,
        amountPaise: 80000,
        method: 'cash',
        idempotencyKey: 'pay-part-1',
      });
    expect(dupPay.status).toBe(409);

    // Partial payment 2: 120,000 paise UPI -> completes order & invoice
    const pay2 = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        orderId: ctx.order.id,
        amountPaise: 120000,
        method: 'upi',
        referenceId: 'UPI-555111',
      });
    expect(pay2.status).toBe(201);

    const invDetail = await request(app)
      .get(`/api/v1/invoices/${ctx.invoice.id}`)
      .set('Cookie', ctx.cookies);
    expect(invDetail.status).toBe(200);
    expect(invDetail.body.data.invoice.status).toBe('paid');
    expect(invDetail.body.data.invoice.balanceDuePaise).toBe(0);
    expect(invDetail.body.data.payments).toHaveLength(2);

    // Stock was deducted (20 - 2 = 18) when payment settled
    const invStock = await request(app)
      .get('/api/v1/inventory')
      .set('Cookie', ctx.cookies);
    expect(invStock.body.data.items[0].quantityOnHand).toBe(18);

    // Refund 50,000 paise as a separate refund transaction
    const refundRes = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        orderId: ctx.order.id,
        amountPaise: 50000,
        method: 'upi',
        type: 'refund',
        parentPaymentId: pay2.body.data.payment.id,
        notes: 'Partial price adjustment',
      });
    expect(refundRes.status).toBe(201);
    expect(refundRes.body.data.payment.type).toBe('refund');
    expect(refundRes.body.data.payment.direction).toBe('outbound');

    // Generate PDF for invoice
    const pdfRes = await request(app)
      .post(`/api/v1/invoices/${ctx.invoice.id}/generate-pdf`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .buffer(true);

    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toMatch(/application\/pdf/);
    expect(pdfRes.body.slice(0, 5).toString()).toBe('%PDF-');
  });

  it('keeps gateway payments pending until verified by HMAC-signed webhook', async () => {
    const ctx = await setupOrderContext('WebhookCorp');

    // Create gateway payment — even if frontend sends status: 'completed', backend forces 'pending'
    const gwPayRes = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        orderId: ctx.order.id,
        amountPaise: 200000,
        method: 'gateway',
        status: 'completed',
        externalGatewayRef: 'GW-ORD-9001',
      });
    expect(gwPayRes.status).toBe(201);
    expect(gwPayRes.body.data.payment.status).toBe('pending');

    // Unsigned / invalid signature webhook fails with 401
    const webhookBody = {
      companyId: ctx.companyId,
      externalGatewayRef: 'GW-ORD-9001',
      eventStatus: 'completed',
      gatewayTransactionId: 'PG-TXN-777',
    };
    const badWebhook = await request(app)
      .post('/api/v1/payments/webhook')
      .set('X-Webhook-Signature', 'forged_signature')
      .send(webhookBody);
    expect(badWebhook.status).toBe(401);

    // Valid HMAC-SHA256 webhook settles payment & order
    const rawJson = JSON.stringify(webhookBody);
    const validSig = crypto
      .createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET)
      .update(rawJson)
      .digest('hex');

    const goodWebhook = await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Signature', validSig)
      .send(rawJson);

    expect(goodWebhook.status).toBe(200);
    expect(goodWebhook.body.data.payment.status).toBe('completed');

    const orderAfter = await request(app)
      .get(`/api/v1/orders/${ctx.order.id}`)
      .set('Cookie', ctx.cookies);
    expect(orderAfter.body.data.order.paymentStatus).toBe('paid');
    expect(orderAfter.body.data.order.status).toBe('completed');
  });
});
