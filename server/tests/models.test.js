const mongoose = require('mongoose');
const {
  Company,
  Product,
  Category,
  Warehouse,
  StockMovement,
  Order,
  Customer,
  User,
  Role,
} = require('../src/models');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/retailflow_erp_test';

describe('Database Models & Validation', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_MONGO_URI);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDatabase();
  });

  it('rejects floating-point paise values on Product', async () => {
    const product = new Product({
      companyId: new mongoose.Types.ObjectId(),
      categoryId: new mongoose.Types.ObjectId(),
      name: 'Sample Rice Bag',
      sku: 'RICE-001',
      costPricePaise: 100.5,
      sellingPricePaise: 15000,
    });

    await expect(product.validate()).rejects.toThrow(/integer value in paise/i);
  });

  it('rejects zero quantityDelta on StockMovement', async () => {
    const movement = new StockMovement({
      companyId: new mongoose.Types.ObjectId(),
      productId: new mongoose.Types.ObjectId(),
      warehouseId: new mongoose.Types.ObjectId(),
      type: 'adjustment_in',
      quantityDelta: 0,
      balanceBefore: 10,
      balanceAfter: 10,
      performedBy: new mongoose.Types.ObjectId(),
    });

    await expect(movement.validate()).rejects.toThrow(/cannot be zero/i);
  });

  it('requires at least one item on Order', async () => {
    const order = new Order({
      companyId: new mongoose.Types.ObjectId(),
      customerId: new mongoose.Types.ObjectId(),
      warehouseId: new mongoose.Types.ObjectId(),
      orderNumber: 'ORD-0001',
      items: [],
      subtotalPaise: 0,
      grandTotalPaise: 0,
      createdBy: new mongoose.Types.ObjectId(),
    });

    await expect(order.validate()).rejects.toThrow(/at least one item/i);
  });

  it('enforces compound unique SKU per companyId while allowing same SKU across different companies', async () => {
    await Product.syncIndexes();
    const companyA = new mongoose.Types.ObjectId();
    const companyB = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();

    await Product.create({
      companyId: companyA,
      categoryId,
      name: 'Tea Pack',
      sku: 'TEA-100',
      costPricePaise: 5000,
      sellingPricePaise: 7500,
    });

    // Same SKU in a different company must succeed
    const otherCompanyProduct = await Product.create({
      companyId: companyB,
      categoryId,
      name: 'Tea Pack B',
      sku: 'TEA-100',
      costPricePaise: 5000,
      sellingPricePaise: 7500,
    });
    expect(otherCompanyProduct.sku).toBe('TEA-100');

    // Duplicate SKU within the same company must fail
    await expect(
      Product.create({
        companyId: companyA,
        categoryId,
        name: 'Tea Pack Duplicate',
        sku: 'TEA-100',
        costPricePaise: 5000,
        sellingPricePaise: 7500,
      })
    ).rejects.toThrow(/E11000/);
  });

  it('verifies all core model classes are registered', () => {
    expect(Company).toBeDefined();
    expect(Category).toBeDefined();
    expect(Warehouse).toBeDefined();
    expect(Customer).toBeDefined();
    expect(User).toBeDefined();
    expect(Role).toBeDefined();
  });
});
