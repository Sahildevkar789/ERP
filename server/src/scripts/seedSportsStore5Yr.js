const mongoose = require('mongoose');
const env = require('../config/environment');
const { connectDatabase, disconnectDatabase } = require('../config/database');
const {
  Company,
  User,
  Warehouse,
  Category,
  Product,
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
  MarketingCampaign,
  MarketingAttribution,
  BusinessEvent,
  Notification,
} = require('../models');

function parseCliArgs(argv = process.argv.slice(2)) {
  const args = {};
  for (const token of argv) {
    if (token.startsWith('--')) {
      const [k, v] = token.slice(2).split('=');
      args[k] = v === undefined ? true : v;
    }
  }
  return args;
}

// Deterministic pseudo-random helper for repeatable realistic data
function makeRng(seed = 20261203) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function addDays(base, deltaDays) {
  return new Date(base.getTime() + deltaDays * 24 * 60 * 60 * 1000);
}

const SPORTS_CATEGORIES = [
  { name: 'Cricket Equipment', slug: 'cricket-equipment', description: 'Bats, leather balls, pads, and gloves' },
  { name: 'Football & Team Sports', slug: 'football-team-sports', description: 'Match footballs, basketballs, and kits' },
  { name: 'Fitness & Gym', slug: 'fitness-gym', description: 'Dumbbells, mats, resistance bands, kettlebells' },
  { name: 'Running & Footwear', slug: 'running-footwear', description: 'Track, turf, and marathon running shoes' },
  { name: 'Badminton & Racquet Sports', slug: 'badminton-racquets', description: 'Graphite racquets, feather shuttles, tennis gear' },
  { name: 'Sports Apparel & Accessories', slug: 'sports-apparel', description: 'Jerseys, duffel bags, sippers, and grips' },
];

const SPORTS_PRODUCTS = [
  { sku: 'SPRT-CRK-001', name: 'SS Ton English Willow Cricket Bat', brand: 'SS', cat: 'cricket-equipment', cost: 420000, price: 680000, tax: 1200, stock: 26, reorder: 8, peak: 'summer' },
  { sku: 'SPRT-CRK-002', name: 'SG Test Match Leather Cricket Ball (Pack of 3)', brand: 'SG', cat: 'cricket-equipment', cost: 95000, price: 165000, tax: 1200, stock: 6, reorder: 12, peak: 'summer' },
  { sku: 'SPRT-CRK-003', name: 'SG Pro Batting Gloves & Pads Combo', brand: 'SG', cat: 'cricket-equipment', cost: 160000, price: 279900, tax: 1200, stock: 30, reorder: 10, peak: 'summer' },
  { sku: 'SPRT-FTB-001', name: 'Nivia Shining Star FIFA-Size 5 Football', brand: 'Nivia', cat: 'football-team-sports', cost: 68000, price: 129900, tax: 1200, stock: 42, reorder: 12, peak: 'monsoon' },
  { sku: 'SPRT-FTB-002', name: 'Cosco Spalding Indoor/Outdoor Basketball', brand: 'Cosco', cat: 'football-team-sports', cost: 72000, price: 139900, tax: 1200, stock: 28, reorder: 10, peak: 'all' },
  { sku: 'SPRT-FIT-001', name: 'Hex Rubber Dumbbell Pair (10kg x 2)', brand: 'Domyos', cat: 'fitness-gym', cost: 195000, price: 329900, tax: 1800, stock: 22, reorder: 8, peak: 'newyear' },
  { sku: 'SPRT-FIT-002', name: 'Anti-Slip 8mm TPE Fitness & Yoga Mat', brand: 'Domyos', cat: 'fitness-gym', cost: 48000, price: 99900, tax: 1200, stock: 5, reorder: 15, peak: 'newyear' },
  { sku: 'SPRT-FIT-003', name: 'Cast Iron Competition Kettlebell 16kg', brand: 'Kobo', cat: 'fitness-gym', cost: 145000, price: 249900, tax: 1800, stock: 18, reorder: 6, peak: 'monsoon' },
  { sku: 'SPRT-RUN-001', name: 'Puma Velocity Nitro Running Shoes', brand: 'Puma', cat: 'running-footwear', cost: 460000, price: 799900, tax: 1200, stock: 24, reorder: 8, peak: 'festive' },
  { sku: 'SPRT-RUN-002', name: 'Nivia Encounter Turf Football Studs', brand: 'Nivia', cat: 'running-footwear', cost: 92000, price: 169900, tax: 1200, stock: 34, reorder: 10, peak: 'monsoon' },
  { sku: 'SPRT-BDM-001', name: 'Yonex Astrox Graphite Badminton Racket', brand: 'Yonex', cat: 'badminton-racquets', cost: 240000, price: 419900, tax: 1200, stock: 25, reorder: 8, peak: 'monsoon' },
  { sku: 'SPRT-BDM-002', name: 'Yonex Mavis 350 Nylon Shuttlecock (6-Tube)', brand: 'Yonex', cat: 'badminton-racquets', cost: 58000, price: 105000, tax: 1200, stock: 7, reorder: 15, peak: 'all' },
  { sku: 'SPRT-BDM-003', name: 'Vector X Carbon Tennis Racquet', brand: 'Vector X', cat: 'badminton-racquets', cost: 185000, price: 319900, tax: 1200, stock: 16, reorder: 6, peak: 'summer' },
  { sku: 'SPRT-APP-001', name: 'Pro-Dry Team Sports Training Jersey', brand: 'Puma', cat: 'sports-apparel', cost: 42000, price: 89900, tax: 500, stock: 65, reorder: 15, peak: 'festive' },
  { sku: 'SPRT-APP-002', name: 'Heavy-Duty 45L Kit & Gym Duffel Bag', brand: 'Nivia', cat: 'sports-apparel', cost: 64000, price: 124900, tax: 1800, stock: 38, reorder: 10, peak: 'festive' },
  { sku: 'SPRT-APP-003', name: 'Insulated Stainless Sports Bottle 1L', brand: 'Vector X', cat: 'sports-apparel', cost: 26000, price: 59900, tax: 1800, stock: 75, reorder: 20, peak: 'summer' },
];

const CUSTOMER_NAMES = [
  ['Rohan Sharma', 'retail'],
  ['St. Xavier Sports Academy', 'wholesale'],
  ['Vikram Joshi', 'retail'],
  ['Ananya Deshmukh', 'ecommerce'],
  ['Metro Gym & Fitness Club', 'wholesale'],
  ['Siddharth Kulkarni', 'retail'],
  ['Priya Nair', 'ecommerce'],
  ['Pune Strikers Cricket Club', 'wholesale'],
  ['Aditya Verma', 'retail'],
  ['SnehaPatil Athletics', 'ecommerce'],
  ['Karan Malhotra', 'walk_in'],
  ['Neha Gupta', 'ecommerce'],
  ['National Public School Sports Wing', 'wholesale'],
  ['Arjun Reddy', 'retail'],
  ['Meera Iyer', 'ecommerce'],
  ['Walk-in Sports Shopper', 'walk_in'],
  ['Ritu Singhania', 'retail'],
  ['Olympic Youth Training Hub', 'wholesale'],
  ['Kabir Bansal', 'ecommerce'],
  ['Harshvardhan Rao', 'retail'],
];

async function seedSportsStore5Yr({ companyId, slug }) {
  const query = companyId
    ? { _id: new mongoose.Types.ObjectId(companyId) }
    : { slug };

  const company = await Company.findOne(query);
  if (!company) {
    throw new Error(`Target company not found (${companyId || slug})`);
  }

  const adminUser = await User.findOne({ companyId: company._id }).sort({ createdAt: 1 });
  if (!adminUser) {
    throw new Error(`No user found for company ${company.name}`);
  }

  const existingSportsOrder = await Order.findOne({
    companyId: company._id,
    orderNumber: /^SPT-5Y-/,
  }).lean();
  if (existingSportsOrder) {
    console.log(
      `Company "${company.name}" (${company._id}) already contains 5-year sports seed data.`
    );
    return { skipped: true, companyId: String(company._id) };
  }

  const rng = makeRng(987654);
  const now = new Date();
  const fiveYearsAgo = addDays(now, -1825);

  // 1. Ensure Warehouses exist
  let warehouses = await Warehouse.find({ companyId: company._id });
  if (warehouses.length === 0) {
    const mainWh = await Warehouse.create({
      companyId: company._id,
      name: 'Main Sports Flagship Store',
      code: 'WH-MAIN',
      isDefault: true,
      address: { city: 'Pune', state: 'Maharashtra', country: 'India' },
    });
    const depotWh = await Warehouse.create({
      companyId: company._id,
      name: 'Club & Tournament Depot',
      code: 'WH-DEPOT',
      isDefault: false,
      address: { city: 'Pune', state: 'Maharashtra', country: 'India' },
    });
    warehouses = [mainWh, depotWh];
  }
  const mainWh = warehouses[0];
  const secondaryWh = warehouses[1] || warehouses[0];

  // 2. Categories
  const categoryMap = new Map();
  for (const catDef of SPORTS_CATEGORIES) {
    const cat = await Category.findOneAndUpdate(
      { companyId: company._id, slug: catDef.slug },
      {
        $setOnInsert: {
          companyId: company._id,
          name: catDef.name,
          slug: catDef.slug,
          description: catDef.description,
          status: 'active',
        },
      },
      { upsert: true, new: true }
    );
    categoryMap.set(catDef.slug, cat);
  }

  // 3. Products, Inventory & Opening Stock Movements
  const productsBySku = new Map();
  const stockMovementsToInsert = [];
  for (const item of SPORTS_PRODUCTS) {
    const cat = categoryMap.get(item.cat);
    let prod = await Product.findOne({ companyId: company._id, sku: item.sku });
    if (!prod) {
      prod = await Product.create({
        companyId: company._id,
        categoryId: cat._id,
        sku: item.sku,
        name: item.name,
        brand: item.brand,
        unit: 'pcs',
        costPricePaise: item.cost,
        sellingPricePaise: item.price,
        mrpPaise: Math.round(item.price * 1.15),
        taxRateBps: item.tax,
        minimumStockLevel: Math.max(3, Math.floor(item.reorder / 2)),
        reorderLevel: item.reorder,
        reorderQuantity: item.reorder * 2,
        trackInventory: true,
        status: 'active',
      });
    }
    productsBySku.set(item.sku, { doc: prod, meta: item });

    const existingInv = await Inventory.findOne({
      companyId: company._id,
      productId: prod._id,
      warehouseId: mainWh._id,
    });
    if (!existingInv) {
      await Inventory.create({
        companyId: company._id,
        productId: prod._id,
        warehouseId: mainWh._id,
        quantityOnHand: item.stock,
        reservedQuantity: 0,
        reorderLevel: item.reorder,
        status: 'active',
      });
      stockMovementsToInsert.push({
        companyId: company._id,
        productId: prod._id,
        warehouseId: mainWh._id,
        type: 'opening_stock',
        quantityDelta: item.stock,
        balanceBefore: 0,
        balanceAfter: item.stock,
        unitCostPaise: item.cost,
        referenceType: 'Adjustment',
        reason: 'Sports Store Inventory Initialization',
        performedBy: adminUser._id,
        createdAt: fiveYearsAgo,
      });

      if (secondaryWh._id.toString() !== mainWh._id.toString()) {
        const depotQty = Math.max(8, Math.round(item.stock * 0.6));
        await Inventory.create({
          companyId: company._id,
          productId: prod._id,
          warehouseId: secondaryWh._id,
          quantityOnHand: depotQty,
          reservedQuantity: 0,
          reorderLevel: item.reorder,
          status: 'active',
        });
      }
    }
  }
  if (stockMovementsToInsert.length > 0) {
    await StockMovement.insertMany(stockMovementsToInsert);
  }

  // Low-stock alerts for the 3 seeded low-stock SKUs
  const lowAlerts = SPORTS_PRODUCTS.filter((p) => p.stock <= p.reorder).map((p) => ({
    companyId: company._id,
    type: 'low_stock',
    severity: 'warning',
    title: `Low stock: ${p.name}`,
    message: `${p.name} (${p.sku}) has ${p.stock} unit(s) remaining (reorder threshold ${p.reorder}).`,
    isRead: false,
  }));
  if (lowAlerts.length > 0) {
    await Notification.insertMany(lowAlerts);
  }

  // 4. Suppliers & Historical Purchase Orders + GRNs across 5 years
  const suppliersData = [
    { name: 'Meerut Cricket & Gear Works', code: 'SUP-MEERUT', phone: '+919811001122', terms: 30 },
    { name: 'Jalandhar Pro Athletics', code: 'SUP-JALANDHAR', phone: '+919822003344', terms: 45 },
    { name: 'Apex Racquet & Fitness Imports', code: 'SUP-APEX', phone: '+919833005566', terms: 30 },
  ];
  const suppliers = [];
  for (const s of suppliersData) {
    const sup = await Supplier.findOneAndUpdate(
      { companyId: company._id, code: s.code },
      {
        $setOnInsert: {
          companyId: company._id,
          name: s.name,
          code: s.code,
          phone: s.phone,
          paymentTermsDays: s.terms,
          status: 'active',
        },
      },
      { upsert: true, new: true }
    );
    suppliers.push(sup);
  }

  const allProductEntries = Array.from(productsBySku.values());
  const purchasesToInsert = [];
  const grnsToInsert = [];
  for (let yr = 0; yr < 5; yr += 1) {
    for (let q = 0; q < 2; q += 1) {
      const poDate = addDays(fiveYearsAgo, yr * 365 + q * 175 + 15);
      if (poDate > now) continue;
      const supplier = suppliers[(yr + q) % suppliers.length];
      const pick = allProductEntries[(yr * 3 + q * 2) % allProductEntries.length];
      const qty = 25 + yr * 4;
      const subtotal = pick.doc.costPricePaise * qty;
      const tax = Math.round((subtotal * pick.doc.taxRateBps) / 10000);
      const grand = subtotal + tax;
      const poId = new mongoose.Types.ObjectId();

      purchasesToInsert.push({
        _id: poId,
        companyId: company._id,
        supplierId: supplier._id,
        warehouseId: mainWh._id,
        poNumber: `PO-SPT-${2021 + yr}-${q + 1}`,
        orderDate: poDate,
        expectedDeliveryDate: addDays(poDate, 5),
        items: [
          {
            productId: pick.doc._id,
            productName: pick.doc.name,
            sku: pick.doc.sku,
            orderedQty: qty,
            receivedQty: qty,
            unitCostPaise: pick.doc.costPricePaise,
            taxRateBps: pick.doc.taxRateBps,
            lineTotalPaise: subtotal + tax,
          },
        ],
        subtotalPaise: subtotal,
        taxTotalPaise: tax,
        grandTotalPaise: grand,
        status: 'received',
        createdBy: adminUser._id,
        approvedBy: adminUser._id,
        approvedAt: addDays(poDate, 1),
        createdAt: poDate,
      });

      grnsToInsert.push({
        companyId: company._id,
        purchaseId: poId,
        supplierId: supplier._id,
        warehouseId: mainWh._id,
        grnNumber: `GRN-SPT-${2021 + yr}-${q + 1}`,
        receivedDate: addDays(poDate, 5),
        items: [
          {
            productId: pick.doc._id,
            productName: pick.doc.name,
            sku: pick.doc.sku,
            receivedQty: qty,
            acceptedQty: qty,
            rejectedQty: 0,
            unitCostPaise: pick.doc.costPricePaise,
            lineTotalPaise: subtotal,
          },
        ],
        totalAmountPaise: subtotal,
        status: 'completed',
        receivedBy: adminUser._id,
        createdAt: addDays(poDate, 5),
      });
    }
  }
  if (purchasesToInsert.length > 0) await Purchase.insertMany(purchasesToInsert);
  if (grnsToInsert.length > 0) await GoodsReceipt.insertMany(grnsToInsert);

  // 5. Customers staggered over 5 years (for New vs Returning cohorts)
  const customers = [];
  for (let i = 0; i < CUSTOMER_NAMES.length; i += 1) {
    const [custName, custType] = CUSTOMER_NAMES[i];
    const joinOffsetDays = Math.floor((i / CUSTOMER_NAMES.length) * 1750);
    const createdAt = addDays(fiveYearsAgo, joinOffsetDays);
    const cust = await Customer.create({
      companyId: company._id,
      name: custName,
      customerCode: `SPT-CUST-${String(i + 1).padStart(3, '0')}`,
      type: custType,
      status: 'active',
      createdAt,
      updatedAt: createdAt,
    });
    customers.push(cust);
  }

  // 6. Business Events (Sports Calendar) & Marketing Campaigns
  const currYear = now.getUTCFullYear();
  await BusinessEvent.insertMany([
    {
      companyId: company._id,
      name: 'IPL & Summer Cricket Peak',
      eventType: 'season',
      seasonTag: 'summer',
      startDate: new Date(Date.UTC(currYear, 2, 15)),
      endDate: new Date(Date.UTC(currYear, 4, 28)),
      isRecurringAnnual: true,
      expectedLiftPercent: 45,
      notes: 'High demand for English Willow bats, leather balls, and team jerseys.',
      isActive: true,
      createdBy: adminUser._id,
    },
    {
      companyId: company._id,
      name: 'Monsoon Indoor & Badminton Surge',
      eventType: 'season',
      seasonTag: 'monsoon',
      startDate: new Date(Date.UTC(currYear, 5, 15)),
      endDate: new Date(Date.UTC(currYear, 8, 15)),
      isRecurringAnnual: true,
      expectedLiftPercent: 30,
      notes: 'Indoor gym equipment, yoga mats, turf football studs, and badminton gear spike.',
      isActive: true,
      createdBy: adminUser._id,
    },
    {
      companyId: company._id,
      name: 'Diwali Sports Gifting & Footwear Fest',
      eventType: 'festival',
      seasonTag: 'diwali',
      startDate: new Date(Date.UTC(currYear, 9, 15)),
      endDate: new Date(Date.UTC(currYear, 10, 12)),
      isRecurringAnnual: true,
      expectedLiftPercent: 50,
      notes: 'Festive gifting drives running shoes, duffel bags, and fitness kits.',
      isActive: true,
      createdBy: adminUser._id,
    },
    {
      companyId: company._id,
      name: 'New Year Fitness Resolution Wave',
      eventType: 'festival',
      seasonTag: 'new_year',
      startDate: new Date(Date.UTC(currYear, 11, 24)),
      endDate: new Date(Date.UTC(currYear + 1, 0, 20)),
      isRecurringAnnual: true,
      expectedLiftPercent: 40,
      notes: 'Home gym dumbbells, kettlebells, yoga mats, and running shoes surge.',
      isActive: true,
      createdBy: adminUser._id,
    },
  ]);

  const campaigns = await MarketingCampaign.insertMany([
    {
      companyId: company._id,
      name: 'Summer Cricket Tournament Drive',
      objective: 'Drive cricket bat and match kit revenue across local clubs',
      channel: 'Instagram',
      utmCampaign: 'cricket-summer-cup',
      budgetPaise: 4500000,
      startDate: addDays(now, -210),
      endDate: addDays(now, -120),
      status: 'completed',
      createdBy: adminUser._id,
    },
    {
      companyId: company._id,
      name: 'Diwali Active Lifestyle Sale',
      objective: 'Promote festive footwear and home gym combos',
      channel: 'Google Ads',
      utmCampaign: 'diwali-sports-fest',
      budgetPaise: 6000000,
      startDate: addDays(now, -65),
      endDate: addDays(now, -15),
      status: 'completed',
      createdBy: adminUser._id,
    },
    {
      companyId: company._id,
      name: 'Winter & New Year Fitness Push',
      objective: 'Capture New Year home-gym and running gear demand',
      channel: 'Facebook',
      utmCampaign: 'newyear-fitness-drive',
      budgetPaise: 5000000,
      startDate: addDays(now, -20),
      endDate: addDays(now, 40),
      status: 'active',
      createdBy: adminUser._id,
    },
  ]);

  await MarketingAttribution.insertMany([
    {
      companyId: company._id,
      campaignId: campaigns[0]._id,
      recordType: 'manual_metric',
      periodStart: addDays(now, -200),
      periodEnd: addDays(now, -130),
      impressions: 84000,
      clicks: 3120,
      websiteVisitors: 2800,
      leads: 320,
      ordersCount: 48,
      attributedRevenuePaise: 24000000,
      spendPaise: 4100000,
      recordedBy: adminUser._id,
    },
    {
      companyId: company._id,
      campaignId: campaigns[1]._id,
      recordType: 'manual_metric',
      periodStart: addDays(now, -60),
      periodEnd: addDays(now, -18),
      impressions: 118000,
      clicks: 4950,
      websiteVisitors: 4200,
      leads: 510,
      ordersCount: 72,
      attributedRevenuePaise: 38000000,
      spendPaise: 5400000,
      recordedBy: adminUser._id,
    },
    {
      companyId: company._id,
      campaignId: campaigns[2]._id,
      recordType: 'manual_metric',
      periodStart: addDays(now, -20),
      periodEnd: now,
      impressions: 52000,
      clicks: 2210,
      websiteVisitors: 1940,
      leads: 215,
      ordersCount: 28,
      attributedRevenuePaise: 14500000,
      spendPaise: 2400000,
      recordedBy: adminUser._id,
    },
  ]);

  // 7. Generate 5 Years (~1825 days) of realistic Sports Orders, Invoices & Payments
  const ordersBatch = [];
  const invoicesBatch = [];
  const paymentsBatch = [];
  const channels = ['pos', 'pos', 'direct', 'ecommerce', 'wholesale'];
  const payMethods = ['upi', 'card', 'cash', 'bank_transfer'];
  let orderSeq = 1;

  for (let dayOffset = 0; dayOffset <= 1825; dayOffset += 1) {
    const dayDate = addDays(fiveYearsAgo, dayOffset);
    if (dayDate > now) break;

    const month = dayDate.getUTCMonth() + 1;
    const yearIndex = dayOffset / 365; // 0..5 YoY growth factor
    const yoyFactor = 0.68 + yearIndex * 0.14;

    // Seasonal demand multiplier for Sports Shop
    let seasonalMultiplier = 1.0;
    let preferredPeaks = ['all'];
    if (month >= 3 && month <= 5) {
      seasonalMultiplier = 1.42;
      preferredPeaks = ['summer', 'all'];
    } else if (month >= 6 && month <= 9) {
      seasonalMultiplier = 1.15;
      preferredPeaks = ['monsoon', 'all'];
    } else if (month === 10 || month === 11) {
      seasonalMultiplier = 1.52;
      preferredPeaks = ['festive', 'all'];
    } else if (month === 12 || month === 1) {
      seasonalMultiplier = 1.36;
      preferredPeaks = ['newyear', 'festive', 'all'];
    }

    // Keep total DB docs fast & crisp (~950-1,100 orders across 5 years, denser in recent 180 days)
    const isRecent180 = dayOffset >= 1645;
    const orderProb = isRecent180
      ? Math.min(0.95, 0.72 * seasonalMultiplier)
      : Math.min(0.75, 0.38 * seasonalMultiplier * yoyFactor);

    if (rng() > orderProb) continue;

    const ordersToday = isRecent180 && rng() < 0.45 * seasonalMultiplier ? 2 : 1;

    for (let oIdx = 0; oIdx < ordersToday; oIdx += 1) {
      const orderTime = new Date(dayDate.getTime() + (10 + oIdx * 5) * 3600 * 1000);
      if (orderTime > now) continue;

      // Pick eligible customer joined on/before this date
      const eligibleCustomers = customers.filter((c) => c.createdAt <= orderTime);
      const customer =
        eligibleCustomers[Math.floor(rng() * eligibleCustomers.length)] || customers[0];

      // Pick 1-2 items favoring seasonal sports items
      const seasonalPool = allProductEntries.filter((p) =>
        preferredPeaks.includes(p.meta.peak)
      );
      const primaryPool = seasonalPool.length && rng() < 0.7 ? seasonalPool : allProductEntries;
      const itemCount = rng() < 0.35 ? 2 : 1;

      const selectedItems = [];
      const usedSkus = new Set();
      for (let k = 0; k < itemCount; k += 1) {
        const pool = k === 0 ? primaryPool : allProductEntries;
        const picked = pool[Math.floor(rng() * pool.length)];
        if (usedSkus.has(picked.doc.sku)) continue;
        usedSkus.add(picked.doc.sku);

        const isWholesale = customer.type === 'wholesale';
        const qty = isWholesale ? 2 + Math.floor(rng() * 5) : 1 + (rng() < 0.2 ? 1 : 0);
        const unitPrice = picked.doc.sellingPricePaise;
        const lineSubtotal = unitPrice * qty;
        const taxPaise = Math.round((lineSubtotal * picked.doc.taxRateBps) / 10000);
        selectedItems.push({
          productId: picked.doc._id,
          productName: picked.doc.name,
          sku: picked.doc.sku,
          quantity: qty,
          unitPricePaise: unitPrice,
          discountPaise: 0,
          taxRateBps: picked.doc.taxRateBps,
          lineTotalPaise: lineSubtotal + taxPaise,
          _sub: lineSubtotal,
          _tax: taxPaise,
        });
      }

      if (!selectedItems.length) continue;

      const subtotalPaise = selectedItems.reduce((s, it) => s + it._sub, 0);
      const taxTotalPaise = selectedItems.reduce((s, it) => s + it._tax, 0);
      const grandTotalPaise = subtotalPaise + taxTotalPaise;
      const warehouse = rng() < 0.78 ? mainWh : secondaryWh;
      const channel = channels[Math.floor(rng() * channels.length)];
      const payMethod = payMethods[Math.floor(rng() * payMethods.length)];

      // Tag some recent orders with UTM campaign slugs
      let utmCampaign = '';
      if (dayOffset >= 1615 && dayOffset <= 1705 && rng() < 0.3) {
        utmCampaign = 'cricket-summer-cup';
      } else if (dayOffset >= 1760 && dayOffset <= 1810 && rng() < 0.35) {
        utmCampaign = 'diwali-sports-fest';
      } else if (dayOffset >= 1805 && rng() < 0.35) {
        utmCampaign = 'newyear-fitness-drive';
      }

      const orderId = new mongoose.Types.ObjectId();
      const invoiceId = new mongoose.Types.ObjectId();
      const seqLabel = String(orderSeq).padStart(5, '0');
      orderSeq += 1;

      const cleanItems = selectedItems.map(({ _sub, _tax, ...rest }) => rest);

      ordersBatch.push({
        _id: orderId,
        companyId: company._id,
        customerId: customer._id,
        warehouseId: warehouse._id,
        orderNumber: `SPT-5Y-${seqLabel}`,
        channel,
        orderDate: orderTime,
        items: cleanItems,
        subtotalPaise,
        discountTotalPaise: 0,
        taxTotalPaise,
        grandTotalPaise,
        paidAmountPaise: grandTotalPaise,
        paymentStatus: 'paid',
        status: 'completed',
        invoiceId,
        stockDeducted: false,
        createdBy: adminUser._id,
        utmCampaign,
        utmSource: utmCampaign ? 'campaign' : '',
        isTest: false,
        createdAt: orderTime,
        updatedAt: orderTime,
      });

      invoicesBatch.push({
        _id: invoiceId,
        companyId: company._id,
        orderId,
        customerId: customer._id,
        invoiceNumber: `INV-SPT-${seqLabel}`,
        issueDate: orderTime,
        dueDate: orderTime,
        customerSnapshot: {
          name: customer.name,
        },
        companySnapshot: {
          name: company.name,
          currency: company.currency || 'INR',
        },
        items: cleanItems.map(({ discountPaise, ...invItem }) => invItem),
        subtotalPaise,
        discountTotalPaise: 0,
        taxTotalPaise,
        grandTotalPaise,
        amountPaidPaise: grandTotalPaise,
        balanceDuePaise: 0,
        status: 'paid',
        createdBy: adminUser._id,
        createdAt: orderTime,
        updatedAt: orderTime,
      });

      paymentsBatch.push({
        companyId: company._id,
        invoiceId,
        orderId,
        customerId: customer._id,
        type: 'payment',
        direction: 'inbound',
        paymentNumber: `PAY-SPT-${seqLabel}`,
        method: payMethod,
        amountPaise: grandTotalPaise,
        paidAt: orderTime,
        status: 'completed',
        recordedBy: adminUser._id,
        createdAt: orderTime,
        updatedAt: orderTime,
      });
    }
  }

  // Insert in chunks of 400
  for (let i = 0; i < ordersBatch.length; i += 400) {
    await Promise.all([
      Order.insertMany(ordersBatch.slice(i, i + 400)),
      Invoice.insertMany(invoicesBatch.slice(i, i + 400)),
      Payment.insertMany(paymentsBatch.slice(i, i + 400)),
    ]);
  }

  // 8. Monthly Operating Expenses across 60 months (5 years)
  const expensesBatch = [];
  for (let m = 0; m < 60; m += 1) {
    const expDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 5, 10, 0, 0)
    );
    const label = `${expDate.getUTCFullYear()}-${String(expDate.getUTCMonth() + 1).padStart(2, '0')}`;
    expensesBatch.push(
      {
        companyId: company._id,
        expenseNumber: `EXP-RENT-${label}`,
        category: 'rent',
        title: `Sports Store Showroom Rent (${label})`,
        amountPaise: 2800000,
        expenseDate: expDate,
        paymentMethod: 'bank_transfer',
        vendorName: 'City Commercial Properties',
        status: 'paid',
        recordedBy: adminUser._id,
        approvedBy: adminUser._id,
      },
      {
        companyId: company._id,
        expenseNumber: `EXP-UTIL-${label}`,
        category: 'utilities',
        title: `Store Utilities & Maintenance (${label})`,
        amountPaise: 420000 + Math.round(rng() * 120000),
        expenseDate: addDays(expDate, 3),
        paymentMethod: 'upi',
        vendorName: 'MSEDCL & Broadband',
        status: 'paid',
        recordedBy: adminUser._id,
        approvedBy: adminUser._id,
      }
    );
  }
  await Expense.insertMany(expensesBatch);

  return {
    skipped: false,
    companyId: String(company._id),
    companyName: company.name,
    categories: SPORTS_CATEGORIES.length,
    products: SPORTS_PRODUCTS.length,
    customers: customers.length,
    ordersCreated: ordersBatch.length,
    expensesCreated: expensesBatch.length,
    purchasesCreated: purchasesToInsert.length,
  };
}

if (require.main === module) {
  const args = parseCliArgs();
  const companyId = args.companyId || process.env.TARGET_COMPANY_ID;
  const slug = args.slug || process.env.TARGET_COMPANY_SLUG;

  if (!companyId && !slug) {
    console.error(
      'Usage: node src/scripts/seedSportsStore5Yr.js --companyId=<id> | --slug=<slug>'
    );
    process.exit(1);
  }

  connectDatabase(env.MONGODB_URI)
    .then(() => seedSportsStore5Yr({ companyId, slug }))
    .then((summary) => {
      console.log('5-year Sports Store seed summary:', summary);
      return disconnectDatabase();
    })
    .catch(async (err) => {
      console.error('Failed to seed 5-year sports store:', err);
      await disconnectDatabase();
      process.exit(1);
    });
}

module.exports = { seedSportsStore5Yr };
