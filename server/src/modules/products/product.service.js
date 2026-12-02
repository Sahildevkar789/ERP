const ApiError = require('../../utils/ApiError');
const { parseCsvRows, toCsv } = require('../../utils/csv');
const {
  Product,
  Category,
  Inventory,
  StockMovement,
  Order,
  Purchase,
  GoodsReceipt,
  Invoice,
  AuditLog,
} = require('../../models');

function formatProduct(p) {
  const categoryObj =
    p.categoryId && typeof p.categoryId === 'object' && p.categoryId._id
      ? {
          id: p.categoryId._id.toString(),
          name: p.categoryId.name,
          slug: p.categoryId.slug,
        }
      : null;

  return {
    id: p._id.toString(),
    companyId: p.companyId.toString(),
    categoryId: categoryObj ? categoryObj.id : p.categoryId?.toString(),
    category: categoryObj,
    name: p.name,
    sku: p.sku,
    barcode: p.barcode || '',
    brand: p.brand || '',
    imageUrl: p.imageUrl || '',
    description: p.description || '',
    unit: p.unit,
    costPricePaise: p.costPricePaise,
    sellingPricePaise: p.sellingPricePaise,
    mrpPaise: p.mrpPaise || 0,
    taxRateBps: p.taxRateBps || 0,
    minimumStockLevel: p.minimumStockLevel ?? 5,
    reorderLevel: p.reorderLevel ?? 10,
    reorderQuantity: p.reorderQuantity ?? 20,
    trackInventory: p.trackInventory,
    status: p.status,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

async function assertCompanyCategory(companyId, categoryId) {
  const category = await Category.findOne({ _id: categoryId, companyId }).lean();
  if (!category) {
    throw new ApiError(404, 'Category not found in your company');
  }
  return category;
}

async function assertUniqueSkuAndBarcode(companyId, sku, barcode, excludeId = null) {
  const skuFilter = {
    companyId,
    sku: sku.toUpperCase(),
    ...(excludeId && { _id: { $ne: excludeId } }),
  };
  const existingSku = await Product.findOne(skuFilter).lean();
  if (existingSku) {
    throw new ApiError(409, `SKU '${sku.toUpperCase()}' already exists in your company`);
  }

  if (barcode && barcode.trim()) {
    const barcodeFilter = {
      companyId,
      barcode: barcode.trim(),
      ...(excludeId && { _id: { $ne: excludeId } }),
    };
    const existingBarcode = await Product.findOne(barcodeFilter).lean();
    if (existingBarcode) {
      throw new ApiError(
        409,
        `Barcode '${barcode.trim()}' is already assigned to another product`
      );
    }
  }
}

async function listProducts(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId };
  if (query.status) {
    filter.status = query.status;
  }
  if (query.categoryId) {
    filter.categoryId = query.categoryId;
  }
  if (query.brand) {
    const escapedBrand = String(query.brand).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.brand = { $regex: escapedBrand, $options: 'i' };
  }
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { sku: { $regex: escaped, $options: 'i' } },
      { barcode: { $regex: escaped, $options: 'i' } },
      { brand: { $regex: escaped, $options: 'i' } },
    ];
  }

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate('categoryId', '_id name slug')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  return {
    products: products.map(formatProduct),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function searchProducts(companyId, queryTerm = '', limit = 15) {
  const trimmed = String(queryTerm || '').trim();
  const filter = { companyId, status: 'active' };
  if (trimmed) {
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { sku: { $regex: escaped, $options: 'i' } },
      { barcode: { $regex: escaped, $options: 'i' } },
      { brand: { $regex: escaped, $options: 'i' } },
    ];
  }

  const results = await Product.find(filter)
    .populate('categoryId', '_id name slug')
    .sort({ name: 1 })
    .limit(Math.min(50, Math.max(1, Number(limit) || 15)))
    .lean();

  return results.map(formatProduct);
}

async function getProductById(companyId, productId) {
  const product = await Product.findOne({ _id: productId, companyId })
    .populate('categoryId', '_id name slug')
    .lean();

  if (!product) {
    throw new ApiError(404, 'Product not found');
  }

  const stockRows = await Inventory.find({ companyId, productId })
    .populate('warehouseId', '_id name code type')
    .lean();

  return {
    product: formatProduct(product),
    stockByWarehouse: stockRows.map((row) => ({
      id: row._id.toString(),
      warehouseId: row.warehouseId?._id?.toString() || '',
      warehouseName: row.warehouseId?.name || '—',
      warehouseCode: row.warehouseId?.code || '—',
      quantityOnHand: row.quantityOnHand,
      reservedQuantity: row.reservedQuantity,
      availableQuantity: row.quantityOnHand - row.reservedQuantity,
      minimumStockLevel: row.minimumStockLevel,
      reorderLevel: row.reorderLevel,
    })),
  };
}

async function createProduct(companyId, actorId, payload, context = {}) {
  await assertCompanyCategory(companyId, payload.categoryId);
  await assertUniqueSkuAndBarcode(companyId, payload.sku, payload.barcode);

  const productData = {
    ...payload,
    companyId,
    sku: payload.sku.toUpperCase(),
  };
  if (!productData.barcode) {
    delete productData.barcode;
  }

  const product = await Product.create(productData);
  const populated = await Product.findById(product._id)
    .populate('categoryId', '_id name slug')
    .lean();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'product.create',
    resource: 'products',
    resourceId: product._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return formatProduct(populated);
}

async function updateProduct(companyId, actorId, productId, payload, context = {}) {
  const product = await Product.findOne({ _id: productId, companyId });
  if (!product) {
    throw new ApiError(404, 'Product not found');
  }

  if (payload.categoryId) {
    await assertCompanyCategory(companyId, payload.categoryId);
  }

  const nextSku = payload.sku ? payload.sku.toUpperCase() : product.sku;
  const nextBarcode =
    payload.barcode !== undefined ? payload.barcode : product.barcode;

  if (payload.sku || payload.barcode !== undefined) {
    await assertUniqueSkuAndBarcode(companyId, nextSku, nextBarcode, productId);
  }

  const updatableFields = [
    'name',
    'description',
    'categoryId',
    'brand',
    'imageUrl',
    'costPricePaise',
    'sellingPricePaise',
    'mrpPaise',
    'taxRateBps',
    'unit',
    'minimumStockLevel',
    'reorderLevel',
    'reorderQuantity',
    'trackInventory',
    'status',
  ];

  for (const field of updatableFields) {
    if (payload[field] !== undefined) {
      product[field] = payload[field];
    }
  }
  if (payload.sku !== undefined) {
    product.sku = nextSku;
  }
  if (payload.barcode !== undefined) {
    product.barcode = payload.barcode ? payload.barcode.trim() : undefined;
  }

  await product.save();

  const populated = await Product.findById(product._id)
    .populate('categoryId', '_id name slug')
    .lean();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'product.update',
    resource: 'products',
    resourceId: product._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return formatProduct(populated);
}

async function deleteProduct(companyId, actorId, productId, context = {}) {
  const product = await Product.findOne({ _id: productId, companyId });
  if (!product) {
    throw new ApiError(404, 'Product not found');
  }

  const [movements, orders, purchases, receipts, invoices, nonZeroStock] =
    await Promise.all([
      StockMovement.countDocuments({ companyId, productId }),
      Order.countDocuments({ companyId, 'items.productId': productId }),
      Purchase.countDocuments({ companyId, 'items.productId': productId }),
      GoodsReceipt.countDocuments({ companyId, 'items.productId': productId }),
      Invoice.countDocuments({ companyId, 'items.productId': productId }),
      Inventory.countDocuments({
        companyId,
        productId,
        quantityOnHand: { $ne: 0 },
      }),
    ]);

  if (
    movements > 0 ||
    orders > 0 ||
    purchases > 0 ||
    receipts > 0 ||
    invoices > 0 ||
    nonZeroStock > 0
  ) {
    throw new ApiError(
      409,
      'Product has historical transactions or active inventory and cannot be deleted. Deactivate it instead.'
    );
  }

  await Inventory.deleteMany({ companyId, productId });
  await product.deleteOne();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'product.delete',
    resource: 'products',
    resourceId: product._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });
}

async function exportProductsCsv(companyId) {
  const products = await Product.find({ companyId })
    .populate('categoryId', 'name')
    .sort({ createdAt: -1 })
    .lean();

  const headers = [
    'sku',
    'name',
    'category',
    'brand',
    'barcode',
    'unit',
    'costPricePaise',
    'sellingPricePaise',
    'taxRateBps',
    'minimumStockLevel',
    'reorderLevel',
    'reorderQuantity',
    'status',
  ];

  const rows = products.map((p) => ({
    sku: p.sku,
    name: p.name,
    category: p.categoryId?.name || '',
    brand: p.brand || '',
    barcode: p.barcode || '',
    unit: p.unit,
    costPricePaise: p.costPricePaise,
    sellingPricePaise: p.sellingPricePaise,
    taxRateBps: p.taxRateBps || 0,
    minimumStockLevel: p.minimumStockLevel ?? 5,
    reorderLevel: p.reorderLevel ?? 10,
    reorderQuantity: p.reorderQuantity ?? 20,
    status: p.status,
  }));

  return toCsv(headers, rows);
}

async function importProductsCsv(companyId, actorId, csvText, context = {}) {
  const parsedRows = parseCsvRows(csvText);
  if (parsedRows.length === 0) {
    throw new ApiError(400, 'CSV file contains no product rows');
  }

  const companyCategories = await Category.find({ companyId }).lean();
  const categoryByName = new Map(
    companyCategories.map((c) => [c.name.toLowerCase(), c])
  );

  const imported = [];
  const errors = [];

  for (let i = 0; i < parsedRows.length; i += 1) {
    const row = parsedRows[i];
    const rowNum = i + 2;
    try {
      const sku = String(row.sku || '').trim().toUpperCase();
      const name = String(row.name || '').trim();
      const categoryName = String(row.category || '').trim();

      if (!sku || !name || !categoryName) {
        throw new Error('sku, name, and category are required');
      }

      const category = categoryByName.get(categoryName.toLowerCase());
      if (!category) {
        throw new Error(`Category '${categoryName}' does not exist in company`);
      }

      const costPricePaise = Number(row.costPricePaise);
      const sellingPricePaise = Number(row.sellingPricePaise);
      if (
        !Number.isInteger(costPricePaise) ||
        costPricePaise < 0 ||
        !Number.isInteger(sellingPricePaise) ||
        sellingPricePaise < 0
      ) {
        throw new Error('costPricePaise and sellingPricePaise must be non-negative integers');
      }

      await assertUniqueSkuAndBarcode(companyId, sku, row.barcode || '');

      const docPayload = {
        companyId,
        categoryId: category._id,
        sku,
        name,
        brand: String(row.brand || '').trim(),
        unit: row.unit || 'pcs',
        costPricePaise,
        sellingPricePaise,
        taxRateBps: Number.isInteger(Number(row.taxRateBps))
          ? Number(row.taxRateBps)
          : 0,
        minimumStockLevel: Number.isInteger(Number(row.minimumStockLevel))
          ? Number(row.minimumStockLevel)
          : 5,
        reorderLevel: Number.isInteger(Number(row.reorderLevel))
          ? Number(row.reorderLevel)
          : 10,
        reorderQuantity: Number.isInteger(Number(row.reorderQuantity))
          ? Number(row.reorderQuantity)
          : 20,
        status: row.status === 'inactive' ? 'inactive' : 'active',
      };
      if (row.barcode && row.barcode.trim()) {
        docPayload.barcode = row.barcode.trim();
      }

      const created = await Product.create(docPayload);
      imported.push(created._id.toString());
    } catch (err) {
      errors.push({ row: rowNum, message: err.message });
    }
  }

  await AuditLog.create({
    companyId,
    actorId,
    action: 'product.import_csv',
    resource: 'products',
    status: imported.length > 0 ? 'success' : 'failure',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
    metadata: { importedCount: imported.length, errorCount: errors.length },
  });

  return {
    importedCount: imported.length,
    errorCount: errors.length,
    errors,
  };
}

module.exports = {
  listProducts,
  searchProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  exportProductsCsv,
  importProductsCsv,
};
