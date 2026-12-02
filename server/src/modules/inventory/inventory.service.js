const mongoose = require('mongoose');
const ApiError = require('../../utils/ApiError');
const { runInTransaction, sessionOptions } = require('../../utils/transaction');
const {
  Company,
  Product,
  Warehouse,
  Inventory,
  StockMovement,
  Notification,
  AuditLog,
} = require('../../models');

const INFLOW_TYPES = new Set([
  'opening_stock',
  'purchase_receipt',
  'adjustment_in',
  'sales_return',
  'return_in',
]);

const OUTFLOW_TYPES = new Set([
  'sale',
  'adjustment_out',
  'purchase_return',
  'damaged',
  'return_out',
]);

function resolveQuantityDelta({ type, quantity, direction }) {
  if (INFLOW_TYPES.has(type)) {
    return Math.abs(quantity);
  }
  if (OUTFLOW_TYPES.has(type)) {
    return -Math.abs(quantity);
  }
  if (type === 'correction') {
    if (direction === 'in') return Math.abs(quantity);
    if (direction === 'out') return -Math.abs(quantity);
    return quantity;
  }
  throw new ApiError(400, `Unsupported movement type: ${type}`);
}

function formatInventoryRow(row) {
  const product = row.productId || {};
  const warehouse = row.warehouseId || {};
  const costPricePaise = product.costPricePaise || 0;
  const availableQuantity = (row.quantityOnHand || 0) - (row.reservedQuantity || 0);

  return {
    id: row._id.toString(),
    companyId: row.companyId.toString(),
    productId: product._id ? product._id.toString() : row.productId?.toString(),
    productName: product.name || 'Unknown Product',
    sku: product.sku || '—',
    unit: product.unit || 'pcs',
    costPricePaise,
    sellingPricePaise: product.sellingPricePaise || 0,
    warehouseId: warehouse._id ? warehouse._id.toString() : row.warehouseId?.toString(),
    warehouseName: warehouse.name || '—',
    warehouseCode: warehouse.code || '—',
    quantityOnHand: row.quantityOnHand,
    reservedQuantity: row.reservedQuantity,
    availableQuantity,
    minimumStockLevel: row.minimumStockLevel ?? product.minimumStockLevel ?? 5,
    reorderLevel: row.reorderLevel ?? product.reorderLevel ?? 10,
    valuationPaise: row.quantityOnHand * costPricePaise,
    lastRestockedAt: row.lastRestockedAt,
    status: row.status,
    updatedAt: row.updatedAt,
  };
}

async function listInventory(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId };
  if (query.warehouseId) {
    filter.warehouseId = query.warehouseId;
  }
  if (query.productId) {
    filter.productId = query.productId;
  }
  if (query.status) {
    filter.status = query.status;
  }

  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matchingProducts = await Product.find({
      companyId,
      $or: [
        { name: { $regex: escaped, $options: 'i' } },
        { sku: { $regex: escaped, $options: 'i' } },
        { barcode: { $regex: escaped, $options: 'i' } },
      ],
    })
      .select('_id')
      .lean();
    filter.productId = { $in: matchingProducts.map((p) => p._id) };
  }

  if (query.lowStockOnly === 'true' || query.lowStockOnly === true) {
    filter.$expr = { $lte: ['$quantityOnHand', '$reorderLevel'] };
  }

  const [rows, total, allCompanyRows] = await Promise.all([
    Inventory.find(filter)
      .populate(
        'productId',
        '_id name sku unit costPricePaise sellingPricePaise minimumStockLevel reorderLevel'
      )
      .populate('warehouseId', '_id name code type')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Inventory.countDocuments(filter),
    Inventory.find({ companyId, status: 'active' })
      .populate('productId', 'costPricePaise')
      .lean(),
  ]);

  let totalUnits = 0;
  let totalValuationPaise = 0;
  let lowStockCount = 0;

  for (const r of allCompanyRows) {
    totalUnits += r.quantityOnHand || 0;
    totalValuationPaise +=
      (r.quantityOnHand || 0) * (r.productId?.costPricePaise || 0);
    if ((r.quantityOnHand || 0) <= (r.reorderLevel || 0)) {
      lowStockCount += 1;
    }
  }

  return {
    items: rows.map(formatInventoryRow),
    summary: {
      totalUnits,
      totalValuationPaise,
      lowStockCount,
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function listLowStock(companyId, query = {}) {
  return listInventory(companyId, {
    ...query,
    lowStockOnly: true,
    status: 'active',
  });
}

async function listStockMovements(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId };
  if (query.productId) filter.productId = query.productId;
  if (query.warehouseId) filter.warehouseId = query.warehouseId;
  if (query.type) filter.type = query.type;

  const [movements, total] = await Promise.all([
    StockMovement.find(filter)
      .populate('productId', '_id name sku unit')
      .populate('warehouseId', '_id name code')
      .populate('performedBy', '_id name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StockMovement.countDocuments(filter),
  ]);

  return {
    movements: movements.map((m) => ({
      id: m._id.toString(),
      companyId: m.companyId.toString(),
      productId: m.productId?._id?.toString() || '',
      productName: m.productId?.name || 'Unknown Product',
      sku: m.productId?.sku || '—',
      warehouseId: m.warehouseId?._id?.toString() || '',
      warehouseName: m.warehouseId?.name || '—',
      warehouseCode: m.warehouseId?.code || '—',
      type: m.type,
      quantityDelta: m.quantityDelta,
      balanceBefore: m.balanceBefore,
      balanceAfter: m.balanceAfter,
      unitCostPaise: m.unitCostPaise,
      referenceType: m.referenceType,
      referenceId: m.referenceId ? m.referenceId.toString() : null,
      reason: m.reason || m.notes || '',
      notes: m.notes || '',
      performedBy: m.performedBy
        ? {
            id: m.performedBy._id.toString(),
            name: m.performedBy.name,
            email: m.performedBy.email,
          }
        : null,
      createdAt: m.createdAt,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function applyAtomicInventoryDelta({
  companyId,
  product,
  warehouse,
  delta,
  allowNegativeInventory,
  session,
}) {
  const existing = await Inventory.findOne(
    { companyId, productId: product._id, warehouseId: warehouse._id },
    null,
    sessionOptions(session)
  ).lean();

  const balanceBefore = existing ? existing.quantityOnHand : 0;

  if (delta < 0 && !allowNegativeInventory) {
    const absDelta = Math.abs(delta);
    const updated = await Inventory.findOneAndUpdate(
      {
        companyId,
        productId: product._id,
        warehouseId: warehouse._id,
        $expr: {
          $gte: [
            { $subtract: ['$quantityOnHand', '$reservedQuantity'] },
            absDelta,
          ],
        },
      },
      {
        $inc: { quantityOnHand: delta },
      },
      {
        new: true,
        ...sessionOptions(session),
      }
    );

    if (!updated) {
      throw new ApiError(
        409,
        `Insufficient available stock for ${product.name} (${product.sku}) in ${warehouse.name}`
      );
    }

    return {
      inventory: updated,
      balanceBefore,
      balanceAfter: updated.quantityOnHand,
    };
  }

  // Positive delta or negative allowed: atomic upsert/increment
  const updated = await Inventory.findOneAndUpdate(
    { companyId, productId: product._id, warehouseId: warehouse._id },
    {
      $inc: { quantityOnHand: delta },
      $setOnInsert: {
        reservedQuantity: 0,
        minimumStockLevel: product.minimumStockLevel ?? 5,
        reorderLevel: product.reorderLevel ?? 10,
        status: 'active',
      },
      ...(delta > 0 && { $set: { lastRestockedAt: new Date() } }),
    },
    {
      upsert: true,
      new: true,
      ...sessionOptions(session),
    }
  );

  return {
    inventory: updated,
    balanceBefore,
    balanceAfter: updated.quantityOnHand,
  };
}

async function adjustStock(companyId, actorId, payload, context = {}) {
  if (payload.idempotencyKey) {
    const existing = await StockMovement.findOne({
      companyId,
      idempotencyKey: payload.idempotencyKey,
    }).lean();
    if (existing) {
      throw new ApiError(409, 'Duplicate inventory transaction detected');
    }
  }

  const [company, product, warehouse] = await Promise.all([
    Company.findById(companyId).lean(),
    Product.findOne({ _id: payload.productId, companyId }).lean(),
    Warehouse.findOne({
      _id: payload.warehouseId,
      companyId,
      status: 'active',
    }).lean(),
  ]);

  if (!company) throw new ApiError(404, 'Company not found');
  if (!product) throw new ApiError(404, 'Product not found in your company');
  if (!warehouse) {
    throw new ApiError(404, 'Active warehouse not found in your company');
  }

  const delta = resolveQuantityDelta(payload);
  const allowNegative = Boolean(company.settings?.allowNegativeInventory);

  return runInTransaction(async (session) => {
    const { inventory, balanceBefore, balanceAfter } =
      await applyAtomicInventoryDelta({
        companyId,
        product,
        warehouse,
        delta,
        allowNegativeInventory: allowNegative,
        session,
      });

    const movementData = {
      companyId,
      productId: product._id,
      warehouseId: warehouse._id,
      type: payload.type,
      quantityDelta: delta,
      balanceBefore,
      balanceAfter,
      unitCostPaise: product.costPricePaise || 0,
      referenceType: payload.referenceType || 'Adjustment',
      referenceId: payload.referenceId || null,
      reason: payload.reason,
      notes: payload.notes || '',
      performedBy: actorId,
      status: 'committed',
      ...(payload.idempotencyKey && { idempotencyKey: payload.idempotencyKey }),
    };

    const [movement] = await StockMovement.create(
      [movementData],
      sessionOptions(session)
    );

    if (balanceAfter <= inventory.reorderLevel) {
      await Notification.create(
        [
          {
            companyId,
            type: 'low_stock',
            severity: balanceAfter <= 0 ? 'critical' : 'warning',
            title: `Low stock alert: ${product.name}`,
            message: `${product.sku} in ${warehouse.name} is at ${balanceAfter} unit(s) (reorder level ${inventory.reorderLevel}).`,
            metadata: {
              productId: product._id,
              warehouseId: warehouse._id,
              balanceAfter,
            },
          },
        ],
        sessionOptions(session)
      );
    }

    await AuditLog.create(
      [
        {
          companyId,
          actorId,
          action: 'inventory.adjust',
          resource: 'inventory',
          resourceId: inventory._id,
          status: 'success',
          ipAddress: context.ipAddress || '',
          userAgent: context.userAgent || '',
          metadata: {
            productId: product._id.toString(),
            warehouseId: warehouse._id.toString(),
            type: payload.type,
            delta,
          },
        },
      ],
      sessionOptions(session)
    );

    return {
      inventory: {
        id: inventory._id.toString(),
        productId: product._id.toString(),
        warehouseId: warehouse._id.toString(),
        quantityOnHand: inventory.quantityOnHand,
        reservedQuantity: inventory.reservedQuantity,
        availableQuantity: inventory.quantityOnHand - inventory.reservedQuantity,
      },
      movement: {
        id: movement._id.toString(),
        type: movement.type,
        quantityDelta: movement.quantityDelta,
        balanceBefore: movement.balanceBefore,
        balanceAfter: movement.balanceAfter,
        reason: movement.reason,
        createdAt: movement.createdAt,
      },
    };
  });
}

async function transferStock(companyId, actorId, payload, context = {}) {
  if (payload.fromWarehouseId === payload.toWarehouseId) {
    throw new ApiError(400, 'Source and destination warehouses must be different');
  }

  const outKey = payload.idempotencyKey
    ? `${payload.idempotencyKey}:out`
    : undefined;
  const inKey = payload.idempotencyKey
    ? `${payload.idempotencyKey}:in`
    : undefined;

  if (outKey) {
    const existing = await StockMovement.findOne({
      companyId,
      idempotencyKey: outKey,
    }).lean();
    if (existing) {
      throw new ApiError(409, 'Duplicate stock transfer transaction detected');
    }
  }

  const [company, product, fromWarehouse, toWarehouse] = await Promise.all([
    Company.findById(companyId).lean(),
    Product.findOne({ _id: payload.productId, companyId }).lean(),
    Warehouse.findOne({
      _id: payload.fromWarehouseId,
      companyId,
      status: 'active',
    }).lean(),
    Warehouse.findOne({
      _id: payload.toWarehouseId,
      companyId,
      status: 'active',
    }).lean(),
  ]);

  if (!company) throw new ApiError(404, 'Company not found');
  if (!product) throw new ApiError(404, 'Product not found in your company');
  if (!fromWarehouse) {
    throw new ApiError(404, 'Active source warehouse not found in your company');
  }
  if (!toWarehouse) {
    throw new ApiError(
      404,
      'Active destination warehouse not found in your company'
    );
  }

  const transferId = new mongoose.Types.ObjectId();
  const allowNegative = Boolean(company.settings?.allowNegativeInventory);

  return runInTransaction(async (session) => {
    const sourceResult = await applyAtomicInventoryDelta({
      companyId,
      product,
      warehouse: fromWarehouse,
      delta: -payload.quantity,
      allowNegativeInventory: allowNegative,
      session,
    });

    const destResult = await applyAtomicInventoryDelta({
      companyId,
      product,
      warehouse: toWarehouse,
      delta: payload.quantity,
      allowNegativeInventory: allowNegative,
      session,
    });

    const [outMovement, inMovement] = await StockMovement.insertMany(
      [
        {
          companyId,
          productId: product._id,
          warehouseId: fromWarehouse._id,
          type: 'transfer_out',
          quantityDelta: -payload.quantity,
          balanceBefore: sourceResult.balanceBefore,
          balanceAfter: sourceResult.balanceAfter,
          unitCostPaise: product.costPricePaise || 0,
          referenceType: 'Transfer',
          referenceId: transferId,
          reason: payload.reason,
          notes: payload.notes || '',
          performedBy: actorId,
          status: 'committed',
          ...(outKey && { idempotencyKey: outKey }),
        },
        {
          companyId,
          productId: product._id,
          warehouseId: toWarehouse._id,
          type: 'transfer_in',
          quantityDelta: payload.quantity,
          balanceBefore: destResult.balanceBefore,
          balanceAfter: destResult.balanceAfter,
          unitCostPaise: product.costPricePaise || 0,
          referenceType: 'Transfer',
          referenceId: transferId,
          reason: payload.reason,
          notes: payload.notes || '',
          performedBy: actorId,
          status: 'committed',
          ...(inKey && { idempotencyKey: inKey }),
        },
      ],
      sessionOptions(session)
    );

    await AuditLog.create(
      [
        {
          companyId,
          actorId,
          action: 'inventory.transfer',
          resource: 'inventory',
          resourceId: transferId,
          status: 'success',
          ipAddress: context.ipAddress || '',
          userAgent: context.userAgent || '',
          metadata: {
            productId: product._id.toString(),
            fromWarehouseId: fromWarehouse._id.toString(),
            toWarehouseId: toWarehouse._id.toString(),
            quantity: payload.quantity,
          },
        },
      ],
      sessionOptions(session)
    );

    return {
      transferId: transferId.toString(),
      sourceInventory: {
        warehouseId: fromWarehouse._id.toString(),
        quantityOnHand: sourceResult.balanceAfter,
      },
      destinationInventory: {
        warehouseId: toWarehouse._id.toString(),
        quantityOnHand: destResult.balanceAfter,
      },
      movements: [outMovement._id.toString(), inMovement._id.toString()],
    };
  });
}

module.exports = {
  listInventory,
  listLowStock,
  listStockMovements,
  adjustStock,
  transferStock,
  applyAtomicInventoryDelta,
};
