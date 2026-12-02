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

describe('Phase 5: Categories & Products APIs', () => {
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

  async function registerTenant(prefix) {
    const res = await request(app).post('/api/v1/auth/register').send({
      companyName: `${prefix} Retail`,
      businessType: 'retail_shop',
      companyEmail: `${prefix.toLowerCase()}@retail.test`,
      companyPhone: '+919876543210',
      adminName: `${prefix} Admin`,
      email: `admin@${prefix.toLowerCase()}.test`,
      password: 'Password@123',
    });
    const cookies = res.headers['set-cookie'];
    return {
      cookies,
      csrf: extractCookieValue(cookies, 'csrfToken'),
      user: res.body.data.user,
    };
  }

  it('supports Category CRUD, search, filtering, and prevents deleting category with products', async () => {
    const tenant = await registerTenant('CatCorp');

    const createRes = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({ name: 'Beverages', description: 'Tea, coffee, and juices' });

    expect(createRes.status).toBe(201);
    const catId = createRes.body.data.category.id;

    // Duplicate category name in same company fails
    const dupRes = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({ name: 'Beverages' });
    expect(dupRes.status).toBe(409);

    // Search & list
    const listRes = await request(app)
      .get('/api/v1/categories?search=Bev')
      .set('Cookie', tenant.cookies);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.categories).toHaveLength(1);

    // Create a product in this category
    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({
        name: 'Assam Gold Tea',
        sku: 'TEA-001',
        categoryId: catId,
        costPricePaise: 12000,
        sellingPricePaise: 18000,
      });
    expect(prodRes.status).toBe(201);

    // Deleting category with linked product must return 409
    const delCatRes = await request(app)
      .delete(`/api/v1/categories/${catId}`)
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf);
    expect(delCatRes.status).toBe(409);

    // Deactivating via PATCH succeeds
    const deactivateRes = await request(app)
      .patch(`/api/v1/categories/${catId}`)
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({ status: 'inactive' });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.category.status).toBe('inactive');
  });

  it('enforces product validation, duplicate SKU/barcode per company, cross-company category isolation, and CSV import/export', async () => {
    await Product.syncIndexes();
    const tenantA = await registerTenant('Alpha');
    const tenantB = await registerTenant('Beta');

    const catA = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf)
      .send({ name: 'Groceries' });
    const catAId = catA.body.data.category.id;

    const catB = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', tenantB.cookies)
      .set('X-CSRF-Token', tenantB.csrf)
      .send({ name: 'Groceries' });
    const catBId = catB.body.data.category.id;

    // Rejects floating-point paise validation
    const invalidPaiseRes = await request(app)
      .post('/api/v1/products')
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf)
      .send({
        name: 'Invalid Price Item',
        sku: 'BAD-1',
        categoryId: catAId,
        costPricePaise: 10.25,
        sellingPricePaise: 2000,
      });
    expect(invalidPaiseRes.status).toBe(400);

    // Cross-company category reference must fail
    const crossCatRes = await request(app)
      .post('/api/v1/products')
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf)
      .send({
        name: 'Hijack Item',
        sku: 'HIJ-1',
        categoryId: catBId,
        costPricePaise: 1000,
        sellingPricePaise: 2000,
      });
    expect(crossCatRes.status).toBe(404);

    // Valid product creation in Tenant A
    const createARes = await request(app)
      .post('/api/v1/products')
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf)
      .send({
        name: 'Basmati Rice 5kg',
        sku: 'RICE-5KG',
        barcode: '8901234567890',
        brand: 'Royal Harvest',
        categoryId: catAId,
        costPricePaise: 45000,
        sellingPricePaise: 59900,
        taxRateBps: 500,
        unit: 'pack',
      });
    expect(createARes.status).toBe(201);
    const prodAId = createARes.body.data.product.id;

    // Duplicate SKU within Tenant A fails with 409
    const dupSkuRes = await request(app)
      .post('/api/v1/products')
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf)
      .send({
        name: 'Other Rice',
        sku: 'RICE-5KG',
        categoryId: catAId,
        costPricePaise: 40000,
        sellingPricePaise: 50000,
      });
    expect(dupSkuRes.status).toBe(409);

    // Same SKU in Tenant B succeeds
    const createBRes = await request(app)
      .post('/api/v1/products')
      .set('Cookie', tenantB.cookies)
      .set('X-CSRF-Token', tenantB.csrf)
      .send({
        name: 'Basmati Rice B',
        sku: 'RICE-5KG',
        categoryId: catBId,
        costPricePaise: 42000,
        sellingPricePaise: 55000,
      });
    expect(createBRes.status).toBe(201);

    // Tenant B cannot view or edit Tenant A's product
    const crossGet = await request(app)
      .get(`/api/v1/products/${prodAId}`)
      .set('Cookie', tenantB.cookies);
    expect(crossGet.status).toBe(404);

    // Search & update
    const searchRes = await request(app)
      .get('/api/v1/products/search?q=Basmati')
      .set('Cookie', tenantA.cookies);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.products).toHaveLength(1);

    const patchRes = await request(app)
      .patch(`/api/v1/products/${prodAId}`)
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf)
      .send({ sellingPricePaise: 62000 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.product.sellingPricePaise).toBe(62000);

    // CSV import & export
    const csvPayload =
      'sku,name,category,brand,unit,costPricePaise,sellingPricePaise\n' +
      'SUGAR-1KG,Organic Sugar 1kg,Groceries,SweetLeaf,kg,4500,6500';
    const importRes = await request(app)
      .post('/api/v1/products/import')
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf)
      .send({ csv: csvPayload });
    expect(importRes.status).toBe(200);
    expect(importRes.body.data.importedCount).toBe(1);

    const exportRes = await request(app)
      .get('/api/v1/products/export')
      .set('Cookie', tenantA.cookies);
    expect(exportRes.status).toBe(200);
    expect(exportRes.text).toContain('RICE-5KG');
    expect(exportRes.text).toContain('SUGAR-1KG');
  });

  it('prevents deleting a product that has stock movement history', async () => {
    const tenant = await registerTenant('GuardCorp');
    const cat = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({ name: 'Electronics' });

    const prod = await request(app)
      .post('/api/v1/products')
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({
        name: 'USB-C Cable',
        sku: 'USBC-01',
        categoryId: cat.body.data.category.id,
        costPricePaise: 15000,
        sellingPricePaise: 29900,
      });
    const prodId = prod.body.data.product.id;

    const wh = await request(app)
      .post('/api/v1/warehouses')
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({ name: 'Main Hub', code: 'MAIN-1', type: 'main' });

    await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({
        productId: prodId,
        warehouseId: wh.body.data.warehouse.id,
        type: 'opening_stock',
        quantity: 25,
        reason: 'Initial opening stock',
      });

    const delRes = await request(app)
      .delete(`/api/v1/products/${prodId}`)
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf);
    expect(delRes.status).toBe(409);
  });
});
