const bcrypt = require('bcrypt');
const { connectDatabase, disconnectDatabase } = require('../config/database');
const env = require('../config/environment');
const { ROLES } = require('../constants/rbac');
const { seedCompanyRoles } = require('../modules/auth/auth.service');
const {
  Company,
  Role,
  User,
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
  Expense,
  Notification,
  AuditLog,
  MarketingCampaign,
  MarketingAttribution,
  BusinessEvent,
  ForecastRun,
} = require('../models');

const DEMO_COMPANY_SLUG = 'demo-retailflow-store';
const DEMO_PASSWORD = process.env.DEMO_USER_PASSWORD || 'Demo@12345';

async function clearExistingDemoCompany() {
  const existing = await Company.findOne({ slug: DEMO_COMPANY_SLUG }).lean();
  if (!existing) return;

  const companyId = existing._id;
  await Promise.all([
    ForecastRun.deleteMany({ companyId }),
    BusinessEvent.deleteMany({ companyId }),
    MarketingAttribution.deleteMany({ companyId }),
    MarketingCampaign.deleteMany({ companyId }),
    RefreshToken.deleteMany({ companyId }),
    AuditLog.deleteMany({ companyId }),
    Notification.deleteMany({ companyId }),
    Expense.deleteMany({ companyId }),
    Payment.deleteMany({ companyId }),
    Invoice.deleteMany({ companyId }),
    Order.deleteMany({ companyId }),
    Customer.deleteMany({ companyId }),
    GoodsReceipt.deleteMany({ companyId }),
    Purchase.deleteMany({ companyId }),
    Supplier.deleteMany({ companyId }),
    StockMovement.deleteMany({ companyId }),
    Inventory.deleteMany({ companyId }),
    Warehouse.deleteMany({ companyId }),
    Product.deleteMany({ companyId }),
    Category.deleteMany({ companyId }),
    User.deleteMany({ companyId }),
    Role.deleteMany({ companyId }),
    Company.deleteOne({ _id: companyId }),
  ]);
}

async function seedDemoData() {
  await clearExistingDemoCompany();

  const company = await Company.create({
    name: '[DEMO] RetailFlow Flagship Store',
    slug: DEMO_COMPANY_SLUG,
    businessType: 'supermarket',
    email: 'demo@retailflow.local',
    phone: '+919800000000',
    gstin: '27DEMOC1234F1Z5',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    address: {
      line1: '100 Commerce Avenue',
      city: 'Mumbai',
      state: 'Maharashtra',
      postalCode: '400001',
      country: 'India',
    },
    settings: {
      allowNegativeInventory: false,
      invoicePrefix: 'DEMO-INV',
      taxEnabled: true,
    },
    status: 'active',
  });

  const roles = await seedCompanyRoles(company._id, null);
  const roleByName = new Map(roles.map((r) => [r.name, r]));
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, env.BCRYPT_SALT_ROUNDS);

  const [adminUser] = await User.insertMany([
    {
      companyId: company._id,
      roleId: roleByName.get(ROLES.COMPANY_ADMIN)._id,
      name: 'Demo Admin',
      email: 'admin@demo.retailflow.local',
      phone: '+919800000001',
      passwordHash,
      status: 'active',
    },
    {
      companyId: company._id,
      roleId: roleByName.get(ROLES.STORE_MANAGER)._id,
      name: 'Demo Store Manager',
      email: 'manager@demo.retailflow.local',
      phone: '+919800000002',
      passwordHash,
      status: 'active',
    },
    {
      companyId: company._id,
      roleId: roleByName.get(ROLES.SALES_EXECUTIVE)._id,
      name: 'Demo POS Cashier',
      email: 'cashier@demo.retailflow.local',
      phone: '+919800000003',
      passwordHash,
      status: 'active',
    },
  ]);

  const categories = await Category.insertMany([
    { companyId: company._id, name: 'Beverages', slug: 'beverages', description: 'Tea, coffee, and drinks' },
    { companyId: company._id, name: 'Staples & Grains', slug: 'staples-grains', description: 'Rice, flour, pulses' },
    { companyId: company._id, name: 'Snacks & Dry Fruits', slug: 'snacks-dry-fruits', description: 'Packaged nuts and snacks' },
    { companyId: company._id, name: 'Personal Care', slug: 'personal-care', description: 'Daily hygiene essentials' },
  ]);
  const catMap = new Map(categories.map((c) => [c.slug, c]));

  const products = await Product.insertMany([
    {
      companyId: company._id,
      categoryId: catMap.get('beverages')._id,
      name: 'Assam Gold Tea 500g',
      sku: 'DEMO-TEA-500',
      barcode: '8901000000011',
      brand: 'TeaCraft',
      unit: 'pack',
      costPricePaise: 18000,
      sellingPricePaise: 26000,
      taxRateBps: 500,
      minimumStockLevel: 10,
      reorderLevel: 20,
      reorderQuantity: 50,
    },
    {
      companyId: company._id,
      categoryId: catMap.get('beverages')._id,
      name: 'Arabica Roast Coffee 250g',
      sku: 'DEMO-COF-250',
      barcode: '8901000000028',
      brand: 'RoastHouse',
      unit: 'pack',
      costPricePaise: 24000,
      sellingPricePaise: 36000,
      taxRateBps: 1200,
      minimumStockLevel: 8,
      reorderLevel: 15,
      reorderQuantity: 40,
    },
    {
      companyId: company._id,
      categoryId: catMap.get('staples-grains')._id,
      name: 'Royal Basmati Rice 5kg',
      sku: 'DEMO-RICE-5KG',
      barcode: '8901000000035',
      brand: 'HarvestPeak',
      unit: 'pack',
      costPricePaise: 42000,
      sellingPricePaise: 59000,
      taxRateBps: 500,
      minimumStockLevel: 10,
      reorderLevel: 25,
      reorderQuantity: 60,
    },
    {
      companyId: company._id,
      categoryId: catMap.get('snacks-dry-fruits')._id,
      name: 'California Almonds 250g',
      sku: 'DEMO-ALM-250',
      barcode: '8901000000042',
      brand: 'NutriPure',
      unit: 'pack',
      costPricePaise: 21000,
      sellingPricePaise: 32000,
      taxRateBps: 1200,
      minimumStockLevel: 10,
      reorderLevel: 20,
      reorderQuantity: 45,
    },
    {
      companyId: company._id,
      categoryId: catMap.get('personal-care')._id,
      name: 'Herbal Hand Wash 500ml',
      sku: 'DEMO-HW-500',
      barcode: '8901000000059',
      brand: 'PureCare',
      unit: 'pcs',
      costPricePaise: 9500,
      sellingPricePaise: 15000,
      taxRateBps: 1800,
      minimumStockLevel: 12,
      reorderLevel: 30,
      reorderQuantity: 50,
    },
  ]);

  const [mainWh, storeWh] = await Warehouse.insertMany([
    {
      companyId: company._id,
      name: 'Mumbai Central Hub',
      code: 'DEMO-HUB-1',
      type: 'main',
      managerId: adminUser._id,
      phone: '+919800000010',
      address: { city: 'Mumbai', state: 'Maharashtra', country: 'India' },
      isDefault: true,
    },
    {
      companyId: company._id,
      name: 'Bandra Flagship Store',
      code: 'DEMO-STR-1',
      type: 'store',
      managerId: adminUser._id,
      phone: '+919800000011',
      address: { city: 'Mumbai', state: 'Maharashtra', country: 'India' },
    },
  ]);

  const [sup1] = await Supplier.insertMany([
    {
      companyId: company._id,
      name: '[DEMO] Sunrise Agro Wholesalers',
      code: 'DEMO-SUP-01',
      contactPerson: 'Vikram Joshi',
      email: 'vikram@demo-supplier.local',
      phone: '+919811110001',
      paymentTermsDays: 14,
    },
    {
      companyId: company._id,
      name: '[DEMO] Metro FMCG Distributors',
      code: 'DEMO-SUP-02',
      contactPerson: 'Neha Kulkarni',
      email: 'neha@demo-fmcg.local',
      phone: '+919811110002',
      paymentTermsDays: 7,
    },
  ]);

  // Seed inventory + opening movements
  const initialStocks = [120, 85, 60, 14, 90];
  for (let i = 0; i < products.length; i += 1) {
    const p = products[i];
    const qty = initialStocks[i];
    await Inventory.create({
      companyId: company._id,
      productId: p._id,
      warehouseId: mainWh._id,
      quantityOnHand: qty,
      reservedQuantity: 0,
      minimumStockLevel: p.minimumStockLevel,
      reorderLevel: p.reorderLevel,
      lastRestockedAt: new Date(),
    });
    await StockMovement.create({
      companyId: company._id,
      productId: p._id,
      warehouseId: mainWh._id,
      type: 'opening_stock',
      quantityDelta: qty,
      balanceBefore: 0,
      balanceAfter: qty,
      unitCostPaise: p.costPricePaise,
      referenceType: 'Adjustment',
      reason: 'Controlled demo opening stock',
      performedBy: adminUser._id,
    });
  }

  // Create a sample received PO & GRN
  const poItem = products[0];
  const po = await Purchase.create({
    companyId: company._id,
    supplierId: sup1._id,
    warehouseId: mainWh._id,
    poNumber: 'DEMO-PO-001',
    items: [
      {
        productId: poItem._id,
        productName: poItem.name,
        sku: poItem.sku,
        orderedQty: 50,
        receivedQty: 50,
        unitCostPaise: poItem.costPricePaise,
        taxRateBps: poItem.taxRateBps,
        lineTotalPaise: 50 * poItem.costPricePaise,
      },
    ],
    subtotalPaise: 50 * poItem.costPricePaise,
    taxTotalPaise: 0,
    discountPaise: 0,
    grandTotalPaise: 50 * poItem.costPricePaise,
    status: 'received',
    supplierBillNumber: 'DEMO-BILL-101',
    createdBy: adminUser._id,
    approvedBy: adminUser._id,
    approvedAt: new Date(),
  });

  await GoodsReceipt.create({
    companyId: company._id,
    purchaseId: po._id,
    supplierId: sup1._id,
    warehouseId: mainWh._id,
    grnNumber: 'DEMO-GRN-001',
    supplierBillNumber: 'DEMO-BILL-101',
    items: [
      {
        productId: poItem._id,
        productName: poItem.name,
        sku: poItem.sku,
        receivedQty: 50,
        acceptedQty: 50,
        rejectedQty: 0,
        unitCostPaise: poItem.costPricePaise,
        lineTotalPaise: 50 * poItem.costPricePaise,
      },
    ],
    totalAmountPaise: 50 * poItem.costPricePaise,
    status: 'completed',
    receivedBy: adminUser._id,
  });

  // Customers
  const [custWalkIn, custRetail, custWholesale] = await Customer.insertMany([
    {
      companyId: company._id,
      name: 'Walk-in Customer',
      customerCode: 'DEMO-WALKIN',
      type: 'walk_in',
    },
    {
      companyId: company._id,
      name: 'Meera Patel',
      customerCode: 'DEMO-CUST-01',
      type: 'retail',
      email: 'meera@demo-cust.local',
      phone: '+919822220001',
    },
    {
      companyId: company._id,
      name: 'Aarav Traders',
      customerCode: 'DEMO-CUST-02',
      type: 'wholesale',
      email: 'orders@aarav-demo.local',
      phone: '+919822220002',
    },
  ]);

  // 18 historical days of valid orders so ML sales forecaster has >=14 days
  const customersCycle = [custWalkIn, custRetail, custWholesale];
  for (let dayOffset = 17; dayOffset >= 0; dayOffset -= 1) {
    const orderDate = new Date(Date.now() - dayOffset * 24 * 60 * 60 * 1000);
    const prod = products[dayOffset % products.length];
    const cust = customersCycle[dayOffset % customersCycle.length];
    const qty = 2 + (dayOffset % 4);
    const subtotalPaise = prod.sellingPricePaise * qty;
    const taxTotalPaise = Math.round((subtotalPaise * prod.taxRateBps) / 10000);
    const grandTotalPaise = subtotalPaise + taxTotalPaise;
    const suffix = String(18 - dayOffset).padStart(3, '0');

    const order = await Order.create({
      companyId: company._id,
      customerId: cust._id,
      warehouseId: mainWh._id,
      orderNumber: `DEMO-ORD-${suffix}`,
      channel: dayOffset % 3 === 0 ? 'wholesale' : 'pos',
      orderDate,
      items: [
        {
          productId: prod._id,
          productName: prod.name,
          sku: prod.sku,
          quantity: qty,
          unitPricePaise: prod.sellingPricePaise,
          discountPaise: 0,
          taxRateBps: prod.taxRateBps,
          lineTotalPaise: grandTotalPaise,
        },
      ],
      subtotalPaise,
      discountTotalPaise: 0,
      taxTotalPaise,
      grandTotalPaise,
      paidAmountPaise: grandTotalPaise,
      paymentStatus: 'paid',
      status: 'completed',
      stockDeducted: true,
      createdBy: adminUser._id,
    });

    const invoice = await Invoice.create({
      companyId: company._id,
      orderId: order._id,
      customerId: cust._id,
      invoiceNumber: `DEMO-INV-${suffix}`,
      issueDate: orderDate,
      customerSnapshot: {
        name: cust.name,
        email: cust.email || '',
        phone: cust.phone || '',
      },
      companySnapshot: {
        name: company.name,
        email: company.email,
        phone: company.phone,
        gstin: company.gstin,
        currency: company.currency,
      },
      items: [
        {
          productId: prod._id,
          productName: prod.name,
          sku: prod.sku,
          quantity: qty,
          unitPricePaise: prod.sellingPricePaise,
          taxRateBps: prod.taxRateBps,
          lineTotalPaise: grandTotalPaise,
        },
      ],
      subtotalPaise,
      discountTotalPaise: 0,
      taxTotalPaise,
      grandTotalPaise,
      amountPaidPaise: grandTotalPaise,
      balanceDuePaise: 0,
      status: 'paid',
      createdBy: adminUser._id,
    });

    order.invoiceId = invoice._id;
    await order.save();

    await Payment.create({
      companyId: company._id,
      invoiceId: invoice._id,
      orderId: order._id,
      customerId: cust._id,
      direction: 'inbound',
      paymentNumber: `DEMO-PAY-${suffix}`,
      method: dayOffset % 2 === 0 ? 'upi' : 'cash',
      amountPaise: grandTotalPaise,
      paidAt: orderDate,
      status: 'completed',
      recordedBy: adminUser._id,
    });
  }

  await Expense.insertMany([
    {
      companyId: company._id,
      expenseNumber: 'DEMO-EXP-001',
      category: 'rent',
      title: 'Store & Warehouse Monthly Rent',
      amountPaise: 4500000,
      expenseDate: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
      paymentMethod: 'bank_transfer',
      vendorName: 'Metro Realty',
      status: 'paid',
      recordedBy: adminUser._id,
      approvedBy: adminUser._id,
    },
    {
      companyId: company._id,
      expenseNumber: 'DEMO-EXP-002',
      category: 'utilities',
      title: 'Electricity & Internet',
      amountPaise: 850000,
      expenseDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      paymentMethod: 'upi',
      vendorName: 'City Utilities',
      status: 'approved',
      recordedBy: adminUser._id,
      approvedBy: adminUser._id,
    },
  ]);

  await Notification.create({
    companyId: company._id,
    type: 'low_stock',
    severity: 'warning',
    title: 'Low stock alert: California Almonds 250g',
    message: 'DEMO-ALM-250 has 14 units remaining (reorder level 20).',
  });

  // Seed demo Growth Intelligence campaigns & metrics
  const [festiveCamp, searchCamp] = await MarketingCampaign.insertMany([
    {
      companyId: company._id,
      name: '[DEMO] Winter Beverage Fest',
      objective: 'Drive repeat online & store sales on Coffee and Tea',
      channel: 'Instagram',
      startDate: new Date(Date.now() - 18 * 24 * 60 * 60 * 1000),
      endDate: new Date(Date.now() + 12 * 24 * 60 * 60 * 1000),
      budgetPaise: 500000,
      targetAudience: 'Urban coffee & tea shoppers aged 22-45',
      promotionDetails: '10% festive combo discount',
      utmCampaign: 'demo_winter_beverage_fest',
      status: 'active',
      createdBy: adminUser._id,
    },
    {
      companyId: company._id,
      name: '[DEMO] Grocery Staples Search Ads',
      objective: 'Acquire new bulk staples buyers via search',
      channel: 'Google Ads',
      startDate: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
      endDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
      budgetPaise: 400000,
      targetAudience: 'Local delivery intent searchers',
      promotionDetails: 'Free store pickup',
      utmCampaign: 'demo_staples_search',
      status: 'active',
      createdBy: adminUser._id,
    },
  ]);

  await MarketingAttribution.insertMany([
    {
      companyId: company._id,
      campaignId: festiveCamp._id,
      recordType: 'manual_metric',
      periodStart: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
      periodEnd: new Date(),
      impressions: 12000,
      clicks: 420,
      websiteVisitors: 380,
      leads: 45,
      ordersCount: 6,
      attributedRevenuePaise: 620000,
      spendPaise: 180000,
      utmCampaign: festiveCamp.utmCampaign,
      attributionModel: 'manual_entry',
      notes: 'Controlled demo Meta/Instagram manual performance snapshot',
      recordedBy: adminUser._id,
    },
    {
      companyId: company._id,
      campaignId: searchCamp._id,
      recordType: 'manual_metric',
      periodStart: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
      periodEnd: new Date(),
      impressions: 4500,
      clicks: 90,
      websiteVisitors: 82,
      leads: 10,
      ordersCount: 1,
      attributedRevenuePaise: 118000,
      spendPaise: 150000,
      utmCampaign: searchCamp.utmCampaign,
      attributionModel: 'manual_entry',
      notes: 'Controlled demo search ads snapshot (high clicks / low conversion example)',
      recordedBy: adminUser._id,
    },
  ]);

  // Attach UTM campaign tags to 2 seeded demo orders to showcase live UTM order attribution
  const sampleOrders = await Order.find({ companyId: company._id }).limit(2);
  for (const ord of sampleOrders) {
    ord.utmCampaign = festiveCamp.utmCampaign;
    ord.utmSource = 'instagram';
    ord.utmMedium = 'paid_social';
    await ord.save();
    await MarketingAttribution.create({
      companyId: company._id,
      campaignId: festiveCamp._id,
      recordType: 'utm_order',
      orderId: ord._id,
      periodStart: ord.orderDate,
      periodEnd: ord.orderDate,
      utmSource: 'instagram',
      utmMedium: 'paid_social',
      utmCampaign: festiveCamp.utmCampaign,
      attributionModel: 'last_touch_utm',
      recordedBy: adminUser._id,
    });
  }

  return {
    companyId: company._id.toString(),
    companyName: company.name,
    adminEmail: 'admin@demo.retailflow.local',
    managerEmail: 'manager@demo.retailflow.local',
    cashierEmail: 'cashier@demo.retailflow.local',
    storeWarehouseId: storeWh._id.toString(),
  };
}

if (require.main === module) {
  connectDatabase()
    .then(() => seedDemoData())
    .then((summary) => {
      console.log('Controlled demo data seeded successfully:', summary);
      return disconnectDatabase();
    })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Demo seed failed:', err);
      process.exit(1);
    });
}

module.exports = { seedDemoData, DEMO_COMPANY_SLUG };
