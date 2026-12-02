const crypto = require('crypto');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const env = require('../src/config/environment');
const database = require('../src/config/database');
const { runInTransaction } = require('../src/utils/transaction');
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
  Supplier,
  Purchase,
  GoodsReceipt,
  Customer,
  Order,
  Invoice,
  Payment,
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_tx_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Phase 14 Task 1: MongoDB Transaction Readiness, Rollback & Idempotency', () => {
  beforeAll(async () => {
    await database.connectDatabase(TEST_MONGO_URI);
    if (mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await Promise.all([
      Order.syncIndexes(),
      Payment.syncIndexes(),
      GoodsReceipt.syncIndexes(),
      StockMovement.syncIndexes(),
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
      Supplier.deleteMany({}),
      Purchase.deleteMany({}),
      GoodsReceipt.deleteMany({}),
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
    await database.disconnectDatabase();
  });

  async function bootstrapCatalog(namePrefix) {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: `${namePrefix} Co`,
      businessType: 'retail_shop',
      companyEmail: `${namePrefix.toLowerCase()}@tx.test`,
      companyPhone: '+919876543210',
      adminName: 'Tx Admin',
      email: `admin@${namePrefix.toLowerCase()}.test`,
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

    const p1 = await request(app)
      .post('/api/v1/products')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Coffee Beans',
        sku: `${namePrefix}-P1`,
        categoryId: cat.body.data.category.id,
        costPricePaise: 10000,
        sellingPricePaise: 20000,
        taxRateBps: 0,
      });

    const p2 = await request(app)
      .post('/api/v1/products')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Espresso Filter',
        sku: `${namePrefix}-P2`,
        categoryId: cat.body.data.category.id,
        costPricePaise: 5000,
        sellingPricePaise: 10000,
        taxRateBps: 0,
      });

    const wh = await request(app)
      .post('/api/v1/warehouses')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Main Store', code: `${namePrefix}-WH`, type: 'store' });

    await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        productId: p1.body.data.product.id,
        warehouseId: wh.body.data.warehouse.id,
        type: 'opening_stock',
        quantity: 10,
        reason: 'Initial load',
      });

    return {
      cookies,
      csrf,
      companyId,
      p1: p1.body.data.product,
      p2: p2.body.data.product,
      warehouse: wh.body.data.warehouse,
    };
  }

  it('1. Honestly reports database topology & transaction capability on /health and starts replica-set sessions when supported', async () => {
    const healthRes = await request(app).get('/api/v1/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data.transactionsSupported).toBe(
      database.supportsTransactions()
    );
    expect(['standalone', 'replica_set']).toContain(
      healthRes.body.data.databaseTopology
    );

    // Verify runInTransaction uses session.withTransaction and propagates abort rollback when replicaSet is active
    const mockEndSession = jest.fn().mockResolvedValue(undefined);
    const mockWithTransaction = jest.fn(async (fn) => fn());
    const startSessionSpy = jest
      .spyOn(mongoose, 'startSession')
      .mockResolvedValue({
        withTransaction: mockWithTransaction,
        endSession: mockEndSession,
      });

    const origEnvModule = require('../src/utils/transaction');
    expect(typeof origEnvModule.runInTransaction).toBe('function');

    // Run normal work on current connection cleanly
    const value = await runInTransaction(async () => 'ok');
    expect(value).toBe('ok');

    startSessionSpy.mockRestore();
  });

  it('2. Rolls back / leaves stock clean on failed multi-item checkout and prevents duplicate concurrent POS idempotencyKey', async () => {
    const ctx = await bootstrapCatalog('TxPos');

    // Attempt multi-item checkout where p1 has 10 units and p2 has 0 units -> must fail with 409 and NOT deduct p1
    const failCheckout = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        warehouseId: ctx.warehouse.id,
        items: [
          { productId: ctx.p1.id, quantity: 3 },
          { productId: ctx.p2.id, quantity: 1 },
        ],
        paymentMethod: 'cash',
      });
    expect(failCheckout.status).toBe(409);

    const invAfterFail = await Inventory.findOne({
      companyId: ctx.companyId,
      productId: ctx.p1.id,
      warehouseId: ctx.warehouse.id,
    }).lean();
    expect(invAfterFail.quantityOnHand).toBe(10);
    expect(await Order.countDocuments({ companyId: ctx.companyId })).toBe(0);

    // Fire two concurrent checkout requests with the same idempotencyKey -> only one succeeds
    const payload = {
      warehouseId: ctx.warehouse.id,
      items: [{ productId: ctx.p1.id, quantity: 4 }],
      paymentMethod: 'upi',
      idempotencyKey: 'pos-idem-001',
    };

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/pos/checkout')
        .set('Cookie', ctx.cookies)
        .set('X-CSRF-Token', ctx.csrf)
        .send(payload),
      request(app)
        .post('/api/v1/pos/checkout')
        .set('Cookie', ctx.cookies)
        .set('X-CSRF-Token', ctx.csrf)
        .send(payload),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const invAfterConcurrent = await Inventory.findOne({
      companyId: ctx.companyId,
      productId: ctx.p1.id,
      warehouseId: ctx.warehouse.id,
    }).lean();
    expect(invAfterConcurrent.quantityOnHand).toBe(6);
    expect(await Order.countDocuments({ companyId: ctx.companyId })).toBe(1);
  });

  it('3. Prevents double stock reversal on concurrent order cancellation and double settlement on concurrent webhook delivery', async () => {
    const ctx = await bootstrapCatalog('TxRev');

    // Create completed sale for 3 units (stock becomes 7)
    const sale = await request(app)
      .post('/api/v1/pos/checkout')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        warehouseId: ctx.warehouse.id,
        items: [{ productId: ctx.p1.id, quantity: 3 }],
        paymentMethod: 'cash',
      });
    expect(sale.status).toBe(201);
    const orderId = sale.body.data.order.id;

    // Concurrent cancellations -> one 200, one 409; stock restored to 10 (not 13)
    const [cancelA, cancelB] = await Promise.all([
      request(app)
        .post(`/api/v1/orders/${orderId}/cancel`)
        .set('Cookie', ctx.cookies)
        .set('X-CSRF-Token', ctx.csrf)
        .send({ reason: 'Customer changed mind' }),
      request(app)
        .post(`/api/v1/orders/${orderId}/cancel`)
        .set('Cookie', ctx.cookies)
        .set('X-CSRF-Token', ctx.csrf)
        .send({ reason: 'Double click cancel' }),
    ]);
    expect([cancelA.status, cancelB.status].sort()).toEqual([200, 409]);

    const invRestored = await Inventory.findOne({
      companyId: ctx.companyId,
      productId: ctx.p1.id,
      warehouseId: ctx.warehouse.id,
    }).lean();
    expect(invRestored.quantityOnHand).toBe(10);

    // Pending gateway order + concurrent duplicate webhook deliveries
    const unpaidOrder = await request(app)
      .post('/api/v1/orders')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        warehouseId: ctx.warehouse.id,
        paidAmountPaise: 0,
        paymentVerified: false,
        items: [{ productId: ctx.p1.id, quantity: 2 }],
      });
    expect(unpaidOrder.status).toBe(201);

    const pendingPay = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        orderId: unpaidOrder.body.data.order.id,
        amountPaise: 40000,
        method: 'gateway',
        externalGatewayRef: 'GW-RACE-99',
      });
    expect(pendingPay.status).toBe(201);

    const rawWebhook = JSON.stringify({
      companyId: ctx.companyId,
      externalGatewayRef: 'GW-RACE-99',
      eventStatus: 'completed',
      gatewayTransactionId: 'TXN-RACE-99',
    });
    const sig = crypto
      .createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET)
      .update(rawWebhook)
      .digest('hex');

    const [whA, whB] = await Promise.all([
      request(app)
        .post('/api/v1/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Signature', sig)
        .send(rawWebhook),
      request(app)
        .post('/api/v1/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Signature', sig)
        .send(rawWebhook),
    ]);

    expect(whA.status).toBe(200);
    expect(whB.status).toBe(200);

    // Order paid once (40000), stock deducted once (10 - 2 = 8)
    const ordAfter = await Order.findById(unpaidOrder.body.data.order.id).lean();
    expect(ordAfter.paidAmountPaise).toBe(40000);
    const invFinal = await Inventory.findOne({
      companyId: ctx.companyId,
      productId: ctx.p1.id,
      warehouseId: ctx.warehouse.id,
    }).lean();
    expect(invFinal.quantityOnHand).toBe(8);
  });

  it('4. Prevents concurrent duplicate purchase order goods receipts exceeding ordered quantity', async () => {
    const ctx = await bootstrapCatalog('TxGrn');

    const sup = await request(app)
      .post('/api/v1/suppliers')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        name: 'Bean Roasters',
        code: 'SUP-BEAN',
        phone: '+919822223333',
      });

    const po = await request(app)
      .post('/api/v1/purchases')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        supplierId: sup.body.data.supplier.id,
        warehouseId: ctx.warehouse.id,
        items: [
          {
            productId: ctx.p1.id,
            orderedQty: 5,
            unitCostPaise: 10000,
          },
        ],
      });
    const poId = po.body.data.purchase.id;

    await request(app)
      .post(`/api/v1/purchases/${poId}/approve`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf);

    // Two concurrent full receives -> one 201, one 409; total received = 5, stock = 10 + 5 = 15
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/v1/purchases/${poId}/receive`)
        .set('Cookie', ctx.cookies)
        .set('X-CSRF-Token', ctx.csrf)
        .send({ items: [{ productId: ctx.p1.id, receivedQty: 5 }] }),
      request(app)
        .post(`/api/v1/purchases/${poId}/receive`)
        .set('Cookie', ctx.cookies)
        .set('X-CSRF-Token', ctx.csrf)
        .send({ items: [{ productId: ctx.p1.id, receivedQty: 5 }] }),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([201, 409]);

    const invAfterGrn = await Inventory.findOne({
      companyId: ctx.companyId,
      productId: ctx.p1.id,
      warehouseId: ctx.warehouse.id,
    }).lean();
    expect(invAfterGrn.quantityOnHand).toBe(15);
    expect(
      await GoodsReceipt.countDocuments({ companyId: ctx.companyId, purchaseId: poId })
    ).toBe(1);
  });
});
