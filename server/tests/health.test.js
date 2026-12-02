const request = require('supertest');
const app = require('../src/app');
const { getDbStatus, isValidMongoUri } = require('../src/config/database');

describe('Backend Health, Swagger & Core Configuration', () => {
  it('GET /health returns 200 and service metadata', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.service).toBe('retailflow-erp-server');
    expect(res.body.data.database).toBe(getDbStatus());
  });

  it('GET /api/v1/health returns 200', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('GET /api/v1/docs.json serves OpenAPI 3 specification', async () => {
    const res = await request(app).get('/api/v1/docs.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.info.title).toBe('RetailFlow ERP API');
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nonexistent');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Route not found');
  });

  it('validates MongoDB URI formats properly', () => {
    expect(isValidMongoUri('mongodb://127.0.0.1:27017/retailflow_erp')).toBe(
      true
    );
    expect(
      isValidMongoUri('mongodb+srv://user:pass@cluster.mongodb.net/db')
    ).toBe(true);
    expect(isValidMongoUri('http://invalid-uri')).toBe(false);
  });
});
