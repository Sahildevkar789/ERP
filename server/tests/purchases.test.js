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
  Supplier,
  Purchase,
  GoodsReceipt,
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Phase 7: Suppliers, Purchase Orders & Goods Receipt Workflow', () => {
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
      Supplier.deleteMany({}),
      Purchase.deleteMany({}),
      GoodsReceipt.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  async function setupProcurementContext(prefix) {
    const reg = await request(app).post('/api/v1/auth/register').send({
      companyName: `${prefix} Supply`,
      businessType: 'distributor',
      companyEmail: `${prefix.toLowerCase()}@supply.test`,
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
      .send({ name: 'Staples' });

    const prod = await request(app)
      .post('/api/v1/products')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'Wheat Flour 10kg',
        sku: 'ATTA-10',
        categoryId: cat.body.data.category.id,
        costPricePaise: 32000,
        sellingPricePaise: 42000,
        taxRateBps: 500,
      });

    const wh = await request(app)
      .post('/api/v1/warehouses')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'North Depot', code: 'WH-N1', type: 'main' });

    const sup = await request(app)
      .post('/api/v1/suppliers')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'GrainCo Wholesale',
        contactPerson: 'Rajesh Mehta',
        email: 'orders@grainco.test',
        phone: '+919811112222',
        paymentTermsDays: 15,
      });

    return {
      cookies,
      csrf,
      product: prod.body.data.product,
      warehouse: wh.body.data.warehouse,
      supplier: sup.body.data.supplier,
    };
  }

  it('executes full PO lifecycle: create -> approve (no stock change) -> partial & full goods receipt -> stock + movement update', async () => {
    const ctx = await setupProcurementContext('ProcA');

    // Create PO for 20 units
    const poRes = await request(app)
      .post('/api/v1/purchases')
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        supplierId: ctx.supplier.id,
        warehouseId: ctx.warehouse.id,
        status: 'pending_approval',
        items: [{ productId: ctx.product.id, orderedQty: 20 }],
      });

    expect(poRes.status).toBe(201);
    const poId = poRes.body.data.purchase.id;
    expect(poRes.body.data.purchase.status).toBe('pending_approval');

    // Cannot receive goods before PO is approved
    const earlyReceive = await request(app)
      .post(`/api/v1/purchases/${poId}/receive`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        items: [{ productId: ctx.product.id, receivedQty: 10 }],
      });
    expect(earlyReceive.status).toBe(409);

    // Stock must still be 0 before approval & receipt
    const invBefore = await request(app)
      .get('/api/v1/inventory')
      .set('Cookie', ctx.cookies);
    expect(invBefore.body.data.items).toHaveLength(0);

    // Approve PO (still must NOT increase stock)
    const approveRes = await request(app)
      .post(`/api/v1/purchases/${poId}/approve`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.purchase.status).toBe('approved');

    const invAfterApprove = await request(app)
      .get('/api/v1/inventory')
      .set('Cookie', ctx.cookies);
    expect(invAfterApprove.body.data.items).toHaveLength(0);

    // Partial Goods Receipt (12 units received, 10 accepted, 2 rejected)
    const grn1Res = await request(app)
      .post(`/api/v1/purchases/${poId}/receive`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        supplierBillNumber: 'BILL-1001',
        idempotencyKey: 'grn-key-1',
        items: [
          {
            productId: ctx.product.id,
            receivedQty: 12,
            acceptedQty: 10,
            rejectedQty: 2,
          },
        ],
      });
    expect(grn1Res.status).toBe(201);
    expect(grn1Res.body.data.purchase.status).toBe('partially_received');

    // Duplicate idempotencyKey must fail with 409
    const dupGrnRes = await request(app)
      .post(`/api/v1/purchases/${poId}/receive`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        idempotencyKey: 'grn-key-1',
        items: [{ productId: ctx.product.id, receivedQty: 5 }],
      });
    expect(dupGrnRes.status).toBe(409);

    // Receiving more than remaining 8 units must fail with 409
    const overReceiveRes = await request(app)
      .post(`/api/v1/purchases/${poId}/receive`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        items: [{ productId: ctx.product.id, receivedQty: 10 }],
      });
    expect(overReceiveRes.status).toBe(409);

    // Receive remaining 8 units -> PO becomes received, stock = 10 + 8 = 18
    const grn2Res = await request(app)
      .post(`/api/v1/purchases/${poId}/receive`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf)
      .send({
        supplierBillNumber: 'BILL-1002',
        items: [{ productId: ctx.product.id, receivedQty: 8 }],
      });
    expect(grn2Res.status).toBe(201);
    expect(grn2Res.body.data.purchase.status).toBe('received');

    const invAfterReceipt = await request(app)
      .get('/api/v1/inventory')
      .set('Cookie', ctx.cookies);
    expect(invAfterReceipt.body.data.items[0].quantityOnHand).toBe(18);

    const movRes = await request(app)
      .get('/api/v1/inventory/movements')
      .set('Cookie', ctx.cookies);
    expect(movRes.body.data.movements).toHaveLength(2);
    expect(movRes.body.data.movements[0].type).toBe('purchase_receipt');

    // Cannot delete supplier that has linked purchase orders
    const delSupRes = await request(app)
      .delete(`/api/v1/suppliers/${ctx.supplier.id}`)
      .set('Cookie', ctx.cookies)
      .set('X-CSRF-Token', ctx.csrf);
    expect(delSupRes.status).toBe(409);
  });

  it('prevents cross-company supplier and purchase order access', async () => {
    const ctxA = await setupProcurementContext('ProcIsoA');
    const ctxB = await setupProcurementContext('ProcIsoB');

    const poARes = await request(app)
      .post('/api/v1/purchases')
      .set('Cookie', ctxA.cookies)
      .set('X-CSRF-Token', ctxA.csrf)
      .send({
        supplierId: ctxA.supplier.id,
        warehouseId: ctxA.warehouse.id,
        items: [{ productId: ctxA.product.id, orderedQty: 5 }],
      });
    const poAId = poARes.body.data.purchase.id;

    const crossGet = await request(app)
      .get(`/api/v1/purchases/${poAId}`)
      .set('Cookie', ctxB.cookies);
    expect(crossGet.status).toBe(404);
  });
});
