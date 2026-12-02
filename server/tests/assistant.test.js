const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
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
  Customer,
  Order,
  AssistantDocument,
  AssistantConversation,
} = require('../src/models');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  const match = setCookieHeaders.find((c) => c.startsWith(prefix));
  return match ? match.split(';')[0].slice(prefix.length) : null;
}

describe('Phase 18: AI Business Assistant & RAG Knowledge Base', () => {
  const originalFetch = global.fetch;

  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
  });

  beforeEach(async () => {
    global.fetch = originalFetch;
    await Promise.all([
      Company.deleteMany({}),
      User.deleteMany({}),
      Role.deleteMany({}),
      RefreshToken.deleteMany({}),
      Category.deleteMany({}),
      Product.deleteMany({}),
      Warehouse.deleteMany({}),
      Inventory.deleteMany({}),
      Customer.deleteMany({}),
      Order.deleteMany({}),
      AssistantDocument.deleteMany({}),
      AssistantConversation.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  async function registerTenant(prefix) {
    const res = await request(app).post('/api/v1/auth/register').send({
      companyName: `${prefix} Retail ERP`,
      businessType: 'retail_shop',
      companyEmail: `${prefix.toLowerCase()}@erp.test`,
      companyPhone: '+919876543210',
      adminName: `${prefix} Admin`,
      email: `admin@${prefix.toLowerCase()}.test`,
      password: 'Password@123',
    });

    const cookies = res.headers['set-cookie'];
    return {
      cookies,
      csrf: extractCookieValue(cookies, 'csrfToken'),
      companyId: res.body.data.user.companyId,
      userId: res.body.data.user.id,
    };
  }

  it('enforces authentication on all assistant endpoints', async () => {
    const resChat = await request(app)
      .post('/api/v1/assistant/chat')
      .send({ message: 'What was our revenue last month?' });
    expect(resChat.status).toBe(401);

    const resDocs = await request(app).get('/api/v1/assistant/documents');
    expect(resDocs.status).toBe(401);

    const resConvs = await request(app).get('/api/v1/assistant/conversations');
    expect(resConvs.status).toBe(401);
  });

  it('answers ERP sales, top product, and low-stock queries accurately and rejects invalid tools', async () => {
    const tenant = await registerTenant('Alpha');

    const [cat, wh, cust] = await Promise.all([
      Category.create({
        companyId: tenant.companyId,
        name: 'Beverages',
        slug: 'beverages',
      }),
      Warehouse.create({
        companyId: tenant.companyId,
        name: 'Central Hub',
        code: 'WH-CEN',
        isDefault: true,
      }),
      Customer.create({
        companyId: tenant.companyId,
        name: 'Walk-in Buyer',
        customerCode: 'CUST-001',
        type: 'walk_in',
      }),
    ]);

    const product = await Product.create({
      companyId: tenant.companyId,
      name: 'Assam Gold Tea',
      sku: 'TEA-GOLD-1',
      categoryId: cat._id,
      costPricePaise: 12000,
      sellingPricePaise: 25000,
      taxRateBps: 0,
      reorderLevel: 10,
      status: 'active',
    });

    await Inventory.create({
      companyId: tenant.companyId,
      productId: product._id,
      warehouseId: wh._id,
      quantityOnHand: 4,
      reservedQuantity: 0,
      reorderLevel: 10,
      status: 'active',
    });

    const now = new Date();
    const lastMonthDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 12, 10, 0, 0)
    );

    await Order.create({
      companyId: tenant.companyId,
      customerId: cust._id,
      warehouseId: wh._id,
      orderNumber: 'ORD-LAST-01',
      channel: 'pos',
      orderDate: lastMonthDate,
      items: [
        {
          productId: product._id,
          productName: product.name,
          sku: product.sku,
          quantity: 5,
          unitPricePaise: 25000,
          discountPaise: 0,
          taxRateBps: 0,
          lineTotalPaise: 125000,
        },
      ],
      subtotalPaise: 125000,
      discountTotalPaise: 0,
      taxTotalPaise: 0,
      grandTotalPaise: 125000,
      status: 'confirmed',
      paymentStatus: 'paid',
      createdBy: tenant.userId,
    });

    // Reject unwhitelisted / arbitrary tool requests
    const badToolRes = await request(app)
      .post('/api/v1/assistant/chat')
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({
        message: 'Run query',
        requestedTools: ['raw_mongo_eval'],
      });
    expect(badToolRes.status).toBe(400);

    // Mock FastAPI service unreachable so deterministic ERP tool synthesis runs cleanly
    global.fetch = jest.fn().mockRejectedValue(new Error('AI service offline'));

    const salesRes = await request(app)
      .post('/api/v1/assistant/chat')
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({
        message: 'What was our total sales revenue last month?',
      });

    expect(salesRes.status).toBe(200);
    expect(salesRes.body.data.message.toolsUsed).toContain('sales_summary');
    expect(salesRes.body.data.message.content).toContain('1,250.00');
    expect(salesRes.body.data.message.reportingPeriod).toContain(
      'Last Calendar Month'
    );

    const convId = salesRes.body.data.conversationId;

    // Follow-up in same conversation asking about low stock
    const lowStockRes = await request(app)
      .post('/api/v1/assistant/chat')
      .set('Cookie', tenant.cookies)
      .set('X-CSRF-Token', tenant.csrf)
      .send({
        conversationId: convId,
        message: 'Which items are low on stock and need reordering?',
      });

    expect(lowStockRes.status).toBe(200);
    expect(lowStockRes.body.data.message.toolsUsed).toContain(
      'low_stock_alerts'
    );
    expect(lowStockRes.body.data.message.content).toContain(
      '1 inventory item(s) are at or below their reorder level'
    );

    // Conversation history endpoints
    const convList = await request(app)
      .get('/api/v1/assistant/conversations')
      .set('Cookie', tenant.cookies);
    expect(convList.status).toBe(200);
    expect(convList.body.data.conversations.length).toBe(1);
    expect(convList.body.data.conversations[0].messageCount).toBe(4);

    const convDetail = await request(app)
      .get(`/api/v1/assistant/conversations/${convId}`)
      .set('Cookie', tenant.cookies);
    expect(convDetail.status).toBe(200);
    expect(convDetail.body.data.messages.length).toBe(4);
  });

  it('enforces RBAC permissions on tools and knowledge base mutations', async () => {
    const tenant = await registerTenant('RbacCo');
    const employeeRole = await Role.findOne({
      companyId: tenant.companyId,
      name: 'Employee',
    });

    const passwordHash = await bcrypt.hash('Password@123', 10);
    await User.create({
      companyId: tenant.companyId,
      name: 'Restricted Clerk',
      email: 'clerk@rbacco.test',
      passwordHash,
      roleId: employeeRole._id,
      status: 'active',
    });

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'clerk@rbacco.test',
      password: 'Password@123',
    });
    const clerkCookies = loginRes.headers['set-cookie'];
    const clerkCsrf = extractCookieValue(clerkCookies, 'csrfToken');

    // Employee lacks reports:read -> explicit profit_summary tool is forbidden (403)
    const forbiddenTool = await request(app)
      .post('/api/v1/assistant/chat')
      .set('Cookie', clerkCookies)
      .set('X-CSRF-Token', clerkCsrf)
      .send({
        message: 'Show profit summary',
        requestedTools: ['profit_summary'],
      });
    expect(forbiddenTool.status).toBe(403);

    // Employee lacks assistant:update -> document upload returns 403
    const forbiddenUpload = await request(app)
      .post('/api/v1/assistant/documents/upload')
      .set('Cookie', clerkCookies)
      .set('X-CSRF-Token', clerkCsrf)
      .attach('file', Buffer.from('Sample SOP'), 'sop.txt');
    expect(forbiddenUpload.status).toBe(403);
  });

  it('uploads, reindexes, deletes KB docs and isolates tenants & invalid file signatures', async () => {
    const tenantA = await registerTenant('DocAlpha');
    const tenantB = await registerTenant('DocBeta');

    // Invalid PDF magic bytes rejected cleanly
    const badPdf = await request(app)
      .post('/api/v1/assistant/documents/upload')
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf)
      .attach('file', Buffer.from('NOT_A_REAL_PDF_HEADER'), 'fake.pdf');
    expect(badPdf.status).toBe(400);

    // Mock FastAPI RAG ingest + delete
    global.fetch = jest.fn().mockImplementation(async (url) => {
      if (String(url).includes('/rag/ingest')) {
        return {
          ok: true,
          json: async () => ({
            company_id: String(tenantA.companyId),
            document_id: 'mock',
            chunk_count: 3,
            char_count: 140,
            embedding_model: 'all-MiniLM-L6-v2',
            status: 'indexed',
          }),
        };
      }
      if (String(url).includes('/rag/documents/')) {
        return {
          ok: true,
          json: async () => ({ deleted_chunks: 3 }),
        };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    });

    const uploadRes = await request(app)
      .post('/api/v1/assistant/documents/upload')
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf)
      .field('title', 'Store Return Guidelines')
      .attach(
        'file',
        Buffer.from('Returns accepted within 14 days with original receipt.'),
        'returns.txt'
      );

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.data.status).toBe('indexed');
    expect(uploadRes.body.data.chunkCount).toBe(3);
    const docId = uploadRes.body.data._id;

    // Tenant B cannot see, reindex, or delete Tenant A's document
    const listB = await request(app)
      .get('/api/v1/assistant/documents')
      .set('Cookie', tenantB.cookies);
    expect(listB.status).toBe(200);
    expect(listB.body.data).toEqual([]);

    const crossReindex = await request(app)
      .post(`/api/v1/assistant/documents/${docId}/reindex`)
      .set('Cookie', tenantB.cookies)
      .set('X-CSRF-Token', tenantB.csrf);
    expect(crossReindex.status).toBe(404);

    const crossDelete = await request(app)
      .delete(`/api/v1/assistant/documents/${docId}`)
      .set('Cookie', tenantB.cookies)
      .set('X-CSRF-Token', tenantB.csrf);
    expect(crossDelete.status).toBe(404);

    // Tenant A can reindex and delete its own document
    const reindexA = await request(app)
      .post(`/api/v1/assistant/documents/${docId}/reindex`)
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf);
    expect(reindexA.status).toBe(200);
    expect(reindexA.body.data.status).toBe('indexed');

    const deleteA = await request(app)
      .delete(`/api/v1/assistant/documents/${docId}`)
      .set('Cookie', tenantA.cookies)
      .set('X-CSRF-Token', tenantA.csrf);
    expect(deleteA.status).toBe(200);
  });
});
