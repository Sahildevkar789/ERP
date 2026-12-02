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
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Phase 6: Warehouses, Inventory & Stock Movements APIs', () => {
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
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  async function setupCompanyWithProductAndWarehouses(prefix) {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: `${prefix} Logistics`,
      businessType: 'wholesaler',
      companyEmail: `${prefix.toLowerCase()}@log.test`,
      companyPhone: '+919876543210',
      adminName: `${prefix} Admin`,
      email: `admin@${prefix.toLowerCase()}.test`,
      password: 'Password@123',
    });

    const cookies = reg.headers['set-cookie'];
    const csrf = extractCookieValue(cookies, 'csrfToken');

    const catRes = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Packaging' });

    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Corrugated Box M',
        sku: 'BOX-M',
        categoryId: catRes.body.data.category.id,
        costPricePaise: 2500,
        sellingPricePaise: 4000,
        minimumStockLevel: 5,
        reorderLevel: 10,
      });

    const wh1 = await request(app)
      .post('/api/v1/warehouses')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Central Warehouse',
        code: 'WH-CENT',
        type: 'main',
        isDefault: true,
      });

    const wh2 = await request(app)
      .post('/api/v1/warehouses')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Retail Store 1',
        code: 'WH-STR1',
        type: 'store',
      });

    return {
      cookies,
      csrf,
      user: reg.body.data.user,
      product: prodRes.body.data.product,
      wh1: wh1.body.data.warehouse,
      wh2: wh2.body.data.warehouse,
    };
  }

  it('records stock increases, decreases, low-stock detection, and complete movement ledger', async () => {
    const ctx = await setupCompanyWithProductAndWarehouses('InvAlpha');

    // Increase via purchase_receipt (+50)
    const addRes = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        productId: ctx.product.id,
        warehouseId: ctx.wh1.id,
        type: 'purchase_receipt',
        quantity: 50,
        reason: 'Received PO #101',
        idempotencyKey: 'tx-po-101',
      });
    expect(addRes.status).toBe(201);
    expect(addRes.body.data.inventory.quantityOnHand).toBe(50);

    // Duplicate idempotencyKey must be rejected with 409
    const dupRes = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        productId: ctx.product.id,
        warehouseId: ctx.wh1.id,
        type: 'purchase_receipt',
        quantity: 50,
        reason: 'Duplicate retry',
        idempotencyKey: 'tx-po-101',
      });
    expect(dupRes.status).toBe(409);

    // Decrease via damaged (-42) -> drops to 8 (<= reorderLevel 10)
    const dmgRes = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        productId: ctx.product.id,
        warehouseId: ctx.wh1.id,
        type: 'damaged',
        quantity: 42,
        reason: 'Water damage in aisle 2',
      });
    expect(dmgRes.status).toBe(201);
    expect(dmgRes.body.data.inventory.quantityOnHand).toBe(8);

    // Prevent negative stock by default (-20 when only 8 on hand)
    const negRes = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        productId: ctx.product.id,
        warehouseId: ctx.wh1.id,
        type: 'sale',
        quantity: 20,
        reason: 'Oversell attempt',
      });
    expect(negRes.status).toBe(409);

    // Low-stock endpoint returns the item
    const lowStockRes = await request(app)
      .get('/api/v1/inventory/low-stock')
      .set('Cookie', ctx.cookies);
    expect(lowStockRes.status).toBe(200);
    expect(lowStockRes.body.data.items).toHaveLength(1);
    expect(lowStockRes.body.data.items[0].quantityOnHand).toBe(8);

    // Movements ledger recorded both movements
    const movRes = await request(app)
      .get('/api/v1/inventory/movements')
      .set('Cookie', ctx.cookies);
    expect(movRes.status).toBe(200);
    expect(movRes.body.data.movements).toHaveLength(2);
    expect(movRes.body.data.movements[0].balanceAfter).toBe(8);
  });

  it('executes inter-warehouse stock transfers and leaves stock unchanged on failed transfer (rollback safety)', async () => {
    const ctx = await setupCompanyWithProductAndWarehouses('TransferCorp');

    await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        productId: ctx.product.id,
        warehouseId: ctx.wh1.id,
        type: 'opening_stock',
        quantity: 30,
        reason: 'Initial balance',
      });

    // Valid transfer of 12 from wh1 -> wh2
    const txRes = await request(app)
      .post('/api/v1/inventory/transfers')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        productId: ctx.product.id,
        fromWarehouseId: ctx.wh1.id,
        toWarehouseId: ctx.wh2.id,
        quantity: 12,
        reason: 'Store replenishment',
      });
    expect(txRes.status).toBe(201);
    expect(txRes.body.data.sourceInventory.quantityOnHand).toBe(18);
    expect(txRes.body.data.destinationInventory.quantityOnHand).toBe(12);

    // Failed transfer (quantity 999 > available 18) leaves balances unchanged
    const failTxRes = await request(app)
      .post('/api/v1/inventory/transfers')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        productId: ctx.product.id,
        fromWarehouseId: ctx.wh1.id,
        toWarehouseId: ctx.wh2.id,
        quantity: 999,
        reason: 'Excess transfer attempt',
      });
    expect(failTxRes.status).toBe(409);

    // Failed transfer to inactive warehouse also rolls back / leaves source untouched
    await request(app)
      .patch(`/api/v1/warehouses/${ctx.wh2.id}`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({ status: 'inactive' });

    const inactiveDestRes = await request(app)
      .post('/api/v1/inventory/transfers')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        productId: ctx.product.id,
        fromWarehouseId: ctx.wh1.id,
        toWarehouseId: ctx.wh2.id,
        quantity: 5,
        reason: 'Transfer to closed warehouse',
      });
    expect(inactiveDestRes.status).toBe(404);

    // Verify source and destination remain 18 and 12
    const invRes = await request(app)
      .get('/api/v1/inventory')
      .set('Cookie', ctx.cookies);
    const byWh = new Map(
      invRes.body.data.items.map((i) => [i.warehouseId, i.quantityOnHand])
    );
    expect(byWh.get(ctx.wh1.id)).toBe(18);
    expect(byWh.get(ctx.wh2.id)).toBe(12);
  });

  it('enforces tenant isolation and RBAC authorization on stock adjustments', async () => {
    const ctxA = await setupCompanyWithProductAndWarehouses('IsoA');
    const ctxB = await setupCompanyWithProductAndWarehouses('IsoB');

    // Tenant A cannot adjust stock into Tenant B's warehouse or product
    const crossAdjust = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', ctxA.cookies)
      .set('X-CSRF-Token', ctxA.csrf)
      .send({
        productId: ctxB.product.id,
        warehouseId: ctxA.wh1.id,
        type: 'opening_stock',
        quantity: 10,
        reason: 'Cross-tenant attempt',
      });
    expect(crossAdjust.status).toBe(404);

    // Create an Employee user in Tenant A and verify they cannot adjust stock (403)
    await request(app)
      .post('/api/v1/companies/users')
      .set('Cookie', ctxA.cookies)
      .set('X-CSRF-Token', ctxA.csrf)
      .send({
        name: 'Basic Staff',
        email: 'staff@isoa.test',
        password: 'Password@123',
        roleName: 'Employee',
      });

    const staffLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'staff@isoa.test',
      password: 'Password@123',
    });
    const staffCookies = staffLogin.headers['set-cookie'];
    const staffCsrf = extractCookieValue(staffCookies, 'csrfToken');

    const unauthAdjust = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', staffCookies)
      .set('X-CSRF-Token', staffCsrf)
      .send({
        productId: ctxA.product.id,
        warehouseId: ctxA.wh1.id,
        type: 'opening_stock',
        quantity: 10,
        reason: 'Unauthorized adjustment',
      });
    expect(unauthAdjust.status).toBe(403);
  });
});
