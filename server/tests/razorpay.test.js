const crypto = require('crypto');
const mongoose = require('mongoose');
const request = require('supertest');

// Set safe deterministic test-mode credentials BEFORE loading app/env
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_retailflowdemo';
process.env.RAZORPAY_KEY_SECRET =
  process.env.RAZORPAY_KEY_SECRET || 'rzp_test_secret_1234567890abcdef';
process.env.RAZORPAY_WEBHOOK_SECRET =
  process.env.RAZORPAY_WEBHOOK_SECRET || 'rzp_webhook_secret_1234567890abcdef';
process.env.RAZORPAY_MODE = 'test';

const app = require('../src/app');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const razorpayService = require('../src/modules/razorpay/razorpay.service');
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
  AuditLog,
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_razorpay_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

function signCheckout(orderId, paymentId, secret = process.env.RAZORPAY_KEY_SECRET) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhook(rawBody, secret = process.env.RAZORPAY_WEBHOOK_SECRET) {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

describe('Razorpay Demo Checkout & ERP Integration', () => {
  jest.setTimeout(20000);
  let orderCounter = 0;

  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
    if (mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await Promise.all([
      Order.syncIndexes(),
      Payment.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    orderCounter = 0;
    razorpayService.setRazorpayClient({
      orders: {
        create: jest.fn(async ({ amount, currency, receipt }) => {
          orderCounter += 1;
          return {
            id: `order_test_${Date.now()}_${orderCounter}`,
            amount,
            currency,
            receipt,
            status: 'created',
          };
        }),
      },
      payments: {
        fetch: jest.fn(async (paymentId) => ({
          id: paymentId,
          status: 'captured',
          method: 'upi',
        })),
      },
    });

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
      AuditLog.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    razorpayService.setRazorpayClient(null);
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  async function setupTenant(prefix) {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: `${prefix} Commerce`,
      businessType: 'ecommerce',
      companyEmail: `${prefix.toLowerCase()}@rzp.test`,
      companyPhone: '+919876543210',
      adminName: `${prefix} Admin`,
      email: `admin@${prefix.toLowerCase()}.rzp.test`,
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
        name: 'Specialty Coffee Pack',
        sku: `${prefix}-COF-01`,
        categoryId: cat.body.data.category.id,
        costPricePaise: 12000,
        sellingPricePaise: 20000,
        taxRateBps: 0,
      });

    const wh = await request(app)
      .post('/api/v1/warehouses')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Web Fulfillment Hub', code: `${prefix}-WEB`, type: 'fulfillment', isDefault: true });

    await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        productId: prod.body.data.product.id,
        warehouseId: wh.body.data.warehouse.id,
        type: 'opening_stock',
        quantity: 10,
        reason: 'Opening',
      });

    return {
      cookies,
      csrf,
      companyId,
      product: prod.body.data.product,
      warehouse: wh.body.data.warehouse,
    };
  }

  it('1. Executes successful test payment end-to-end: updates order, payment, invoice, deducts inventory once, logs audit, and lists on admin dashboard', async () => {
    const ctx = await setupTenant('RzpAlpha');

    const createRes = await request(app)
      .post('/api/v1/razorpay/create-order')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        warehouseId: ctx.warehouse.id,
        idempotencyKey: 'chk-success-1',
        customer: {
          name: 'Priya Shopper',
          email: 'priya@shop.test',
          phone: '+919811223344',
          address: {
            line1: '12 Linking Rd',
            city: 'Mumbai',
            state: 'Maharashtra',
            postalCode: '400050',
          },
        },
        items: [{ productId: ctx.product.id, quantity: 2 }],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.mode).toBe('test');
    expect(createRes.body.data.razorpayOrder.amount).toBe(40000);
    expect(createRes.body.data.payment.status).toBe('pending');
    expect(createRes.body.data.keySecret).toBeUndefined();

    // Inventory MUST NOT be deducted before verified payment
    const stockBefore = await Inventory.findOne({
      companyId: ctx.companyId,
      productId: ctx.product.id,
      warehouseId: ctx.warehouse.id,
    }).lean();
    expect(stockBefore.quantityOnHand).toBe(10);

    const rzpOrderId = createRes.body.data.razorpayOrder.id;
    const rzpPaymentId = 'pay_test_success_001';
    const sig = signCheckout(rzpOrderId, rzpPaymentId);

    const verifyRes = await request(app)
      .post('/api/v1/razorpay/verify-payment')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPaymentId,
        razorpay_signature: sig,
      });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.payment.status).toBe('completed');
    expect(verifyRes.body.data.payment.signatureVerified).toBe(true);
    expect(verifyRes.body.data.payment.gatewayEnvironment).toBe('test');
    expect(verifyRes.body.data.invoice.status).toBe('paid');

    // Inventory deducted strictly once: 10 - 2 = 8
    const stockAfter = await Inventory.findOne({
      companyId: ctx.companyId,
      productId: ctx.product.id,
      warehouseId: ctx.warehouse.id,
    }).lean();
    expect(stockAfter.quantityOnHand).toBe(8);
    expect(
      await StockMovement.countDocuments({
        companyId: ctx.companyId,
        referenceId: createRes.body.data.erpOrder.id,
        type: 'sale',
      })
    ).toBe(1);

    // Audit logged
    const audit = await AuditLog.findOne({
      companyId: ctx.companyId,
      action: 'payment.razorpay.verified',
    }).lean();
    expect(audit).toBeTruthy();

    // Appears in ERP Razorpay payment dashboard
    const listRes = await request(app)
      .get('/api/v1/razorpay/payments')
      .set('Cookie', ctx.cookies);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.payments).toHaveLength(1);
    expect(listRes.body.data.payments[0].razorpayPaymentId).toBe(rzpPaymentId);
    expect(listRes.body.data.payments[0].gatewayEnvironment).toBe('test');
  });

  it('2. Handles failed payments, invalid signatures, and amount mismatch without deducting inventory', async () => {
    const ctx = await setupTenant('RzpFail');

    const createRes = await request(app)
      .post('/api/v1/razorpay/create-order')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        warehouseId: ctx.warehouse.id,
        items: [{ productId: ctx.product.id, quantity: 3 }],
      });
    const rzpOrderId = createRes.body.data.razorpayOrder.id;

    // Invalid checkout signature rejected
    const badSigRes = await request(app)
      .post('/api/v1/razorpay/verify-payment')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: 'pay_test_bad_sig',
        razorpay_signature: 'tampered_signature_0000000000',
      });
    expect(badSigRes.status).toBe(400);

    // Amount mismatch rejected cleanly even with valid signature
    const validSig = signCheckout(rzpOrderId, 'pay_test_mismatch');
    const mismatchRes = await request(app)
      .post('/api/v1/razorpay/verify-payment')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: 'pay_test_mismatch',
        razorpay_signature: validSig,
        amountPaise: 100, // order is 60000 paise
      });
    expect(mismatchRes.status).toBe(409);
    expect(mismatchRes.body.message).toMatch(/amount mismatch/i);

    // Record failure -> payment marked failed, inventory stays 10, subsequent verify fails with 409
    const failRes = await request(app)
      .post('/api/v1/razorpay/payment-failed')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: 'pay_test_declined',
        reason: 'Card declined by issuer',
        errorCode: 'BAD_REQUEST_ERROR',
      });
    expect(failRes.status).toBe(200);
    expect(failRes.body.data.payment.status).toBe('failed');

    const retryVerify = await request(app)
      .post('/api/v1/razorpay/verify-payment')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: 'pay_test_declined',
        razorpay_signature: signCheckout(rzpOrderId, 'pay_test_declined'),
      });
    expect(retryVerify.status).toBe(409);

    const stock = await Inventory.findOne({
      companyId: ctx.companyId,
      productId: ctx.product.id,
    }).lean();
    expect(stock.quantityOnHand).toBe(10);
  });

  it('3. Protects against duplicate checkout, invalid & duplicate webhooks, unauthorized access, and cross-company verification', async () => {
    const alpha = await setupTenant('RzpSecA');
    const beta = await setupTenant('RzpSecB');

    // Unauthorized access blocked
    const unauthCreate = await request(app)
      .post('/api/v1/razorpay/create-order')
      .send({ items: [{ productId: alpha.product.id, quantity: 1 }] });
    expect(unauthCreate.status).toBe(401);

    const unauthList = await request(app).get('/api/v1/razorpay/payments');
    expect(unauthList.status).toBe(401);

    // Create order + duplicate idempotencyKey blocked
    const checkoutPayload = {
      warehouseId: alpha.warehouse.id,
      idempotencyKey: 'dup-rzp-order-1',
      items: [{ productId: alpha.product.id, quantity: 2 }],
    };
    const first = await request(app)
      .post('/api/v1/razorpay/create-order')
      .set('Cookie', alpha.cookies)
      .set('X-CSRF-Token', alpha.csrf)
      .send(checkoutPayload);
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/v1/razorpay/create-order')
      .set('Cookie', alpha.cookies)
      .set('X-CSRF-Token', alpha.csrf)
      .send(checkoutPayload);
    expect(second.status).toBe(409);

    const rzpOrderId = first.body.data.razorpayOrder.id;

    // Cross-company verification rejected with 404
    const crossVerify = await request(app)
      .post('/api/v1/razorpay/verify-payment')
      .set('Cookie', beta.cookies)
      .set('X-CSRF-Token', beta.csrf)
      .send({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: 'pay_cross_tenant',
        razorpay_signature: signCheckout(rzpOrderId, 'pay_cross_tenant'),
      });
    expect(crossVerify.status).toBe(404);

    // Invalid webhook signature rejected with 401
    const webhookBodyObj = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_001',
            order_id: rzpOrderId,
            amount: 40000,
            method: 'upi',
          },
        },
      },
    };
    const rawWebhook = JSON.stringify(webhookBodyObj);

    const badWebhook = await request(app)
      .post('/api/v1/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'forged_webhook_sig')
      .set('X-Razorpay-Event-Id', 'evt_001')
      .send(rawWebhook);
    expect(badWebhook.status).toBe(401);

    // Valid webhook #1 settles payment & deducts inventory once
    const validWhSig = signWebhook(rawWebhook);
    const wh1 = await request(app)
      .post('/api/v1/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', validWhSig)
      .set('X-Razorpay-Event-Id', 'evt_001')
      .send(rawWebhook);
    expect(wh1.status).toBe(200);
    expect(wh1.body.data.status).toBe('completed');
    expect(wh1.body.data.alreadyProcessed).toBe(false);

    // Duplicate webhook #2 with same event ID & verify-payment afterwards stay idempotent
    const wh2 = await request(app)
      .post('/api/v1/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', validWhSig)
      .set('X-Razorpay-Event-Id', 'evt_001')
      .send(rawWebhook);
    expect(wh2.status).toBe(200);
    expect(wh2.body.data.alreadyProcessed).toBe(true);

    const stockAfterDup = await Inventory.findOne({
      companyId: alpha.companyId,
      productId: alpha.product.id,
      warehouseId: alpha.warehouse.id,
    }).lean();
    expect(stockAfterDup.quantityOnHand).toBe(8);

    // Cross-company payment ledger isolation
    const betaList = await request(app)
      .get('/api/v1/razorpay/payments')
      .set('Cookie', beta.cookies);
    expect(betaList.status).toBe(200);
    expect(betaList.body.data.payments).toHaveLength(0);
  });
});
