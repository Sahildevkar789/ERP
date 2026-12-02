const ApiError = require('../../utils/ApiError');
const { generateRandomToken } = require('../../utils/crypto');
const { runInTransaction, sessionOptions } = require('../../utils/transaction');
const { applyAtomicInventoryDelta } = require('../inventory/inventory.service');
const {
  Purchase,
  GoodsReceipt,
  Supplier,
  Warehouse,
  Product,
  StockMovement,
  AuditLog,
} = require('../../models');

function formatPurchase(po) {
  const supplier =
    po.supplierId && typeof po.supplierId === 'object' && po.supplierId._id
      ? {
          id: po.supplierId._id.toString(),
          name: po.supplierId.name,
          code: po.supplierId.code,
        }
      : null;

  const warehouse =
    po.warehouseId && typeof po.warehouseId === 'object' && po.warehouseId._id
      ? {
          id: po.warehouseId._id.toString(),
          name: po.warehouseId.name,
          code: po.warehouseId.code,
        }
      : null;

  return {
    id: po._id.toString(),
    companyId: po.companyId.toString(),
    poNumber: po.poNumber,
    supplierId: supplier ? supplier.id : po.supplierId?.toString(),
    supplier,
    warehouseId: warehouse ? warehouse.id : po.warehouseId?.toString(),
    warehouse,
    orderDate: po.orderDate,
    expectedDeliveryDate: po.expectedDeliveryDate,
    items: (po.items || []).map((item) => ({
      productId: item.productId?.toString(),
      productName: item.productName,
      sku: item.sku,
      orderedQty: item.orderedQty,
      receivedQty: item.receivedQty,
      unitCostPaise: item.unitCostPaise,
      taxRateBps: item.taxRateBps,
      lineTotalPaise: item.lineTotalPaise,
    })),
    subtotalPaise: po.subtotalPaise,
    taxTotalPaise: po.taxTotalPaise,
    discountPaise: po.discountPaise,
    grandTotalPaise: po.grandTotalPaise,
    status: po.status,
    supplierBillNumber: po.supplierBillNumber || '',
    supplierBillDate: po.supplierBillDate,
    notes: po.notes || '',
    createdBy: po.createdBy?.toString(),
    approvedBy: po.approvedBy ? po.approvedBy.toString() : null,
    approvedAt: po.approvedAt,
    cancelledAt: po.cancelledAt,
    cancelReason: po.cancelReason || '',
    createdAt: po.createdAt,
    updatedAt: po.updatedAt,
  };
}

async function buildPurchaseLineItems(companyId, rawItems, discountPaise = 0) {
  const productIds = rawItems.map((i) => i.productId);
  const products = await Product.find({
    _id: { $in: productIds },
    companyId,
  }).lean();
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));

  let subtotalPaise = 0;
  let taxTotalPaise = 0;

  const normalizedItems = rawItems.map((item) => {
    const product = productMap.get(item.productId);
    if (!product) {
      throw new ApiError(404, `Product ${item.productId} not found in company`);
    }

    const unitCostPaise =
      item.unitCostPaise !== undefined
        ? item.unitCostPaise
        : product.costPricePaise;
    const taxRateBps =
      item.taxRateBps !== undefined ? item.taxRateBps : product.taxRateBps || 0;

    const baseTotalPaise = unitCostPaise * item.orderedQty;
    const taxPaise = Math.round((baseTotalPaise * taxRateBps) / 10000);
    const lineTotalPaise = baseTotalPaise + taxPaise;

    subtotalPaise += baseTotalPaise;
    taxTotalPaise += taxPaise;

    return {
      productId: product._id,
      productName: product.name,
      sku: product.sku,
      orderedQty: item.orderedQty,
      receivedQty: 0,
      unitCostPaise,
      taxRateBps,
      lineTotalPaise,
    };
  });

  if (discountPaise > subtotalPaise + taxTotalPaise) {
    throw new ApiError(400, 'Discount cannot exceed purchase order total');
  }

  const grandTotalPaise = subtotalPaise + taxTotalPaise - discountPaise;

  return {
    items: normalizedItems,
    subtotalPaise,
    taxTotalPaise,
    discountPaise,
    grandTotalPaise,
  };
}

async function listPurchases(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId };
  if (query.status) filter.status = query.status;
  if (query.supplierId) filter.supplierId = query.supplierId;
  if (query.warehouseId) filter.warehouseId = query.warehouseId;
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.poNumber = { $regex: escaped, $options: 'i' };
  }

  const [purchases, total] = await Promise.all([
    Purchase.find(filter)
      .populate('supplierId', '_id name code')
      .populate('warehouseId', '_id name code')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Purchase.countDocuments(filter),
  ]);

  return {
    purchases: purchases.map(formatPurchase),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getPurchaseById(companyId, purchaseId) {
  const purchase = await Purchase.findOne({ _id: purchaseId, companyId })
    .populate('supplierId', '_id name code phone email')
    .populate('warehouseId', '_id name code')
    .lean();

  if (!purchase) {
    throw new ApiError(404, 'Purchase order not found');
  }

  const receipts = await GoodsReceipt.find({ companyId, purchaseId })
    .populate('receivedBy', '_id name email')
    .sort({ createdAt: -1 })
    .lean();

  return {
    purchase: formatPurchase(purchase),
    receipts: receipts.map((r) => ({
      id: r._id.toString(),
      grnNumber: r.grnNumber,
      receivedDate: r.receivedDate,
      supplierBillNumber: r.supplierBillNumber || '',
      supplierBillDate: r.supplierBillDate,
      totalAmountPaise: r.totalAmountPaise,
      status: r.status,
      items: r.items,
      notes: r.notes || '',
      receivedBy: r.receivedBy
        ? { id: r.receivedBy._id.toString(), name: r.receivedBy.name }
        : null,
      createdAt: r.createdAt,
    })),
  };
}

async function createPurchase(companyId, actorId, payload, context = {}) {
  const [supplier, warehouse] = await Promise.all([
    Supplier.findOne({
      _id: payload.supplierId,
      companyId,
      status: 'active',
    }).lean(),
    Warehouse.findOne({
      _id: payload.warehouseId,
      companyId,
      status: 'active',
    }).lean(),
  ]);

  if (!supplier) {
    throw new ApiError(404, 'Active supplier not found in your company');
  }
  if (!warehouse) {
    throw new ApiError(404, 'Active warehouse not found in your company');
  }

  const poNumber = (
    payload.poNumber || `PO-${Date.now().toString().slice(-6)}-${generateRandomToken(2).toUpperCase()}`
  ).toUpperCase();

  const existingPo = await Purchase.findOne({ companyId, poNumber }).lean();
  if (existingPo) {
    throw new ApiError(409, `Purchase order '${poNumber}' already exists`);
  }

  const totals = await buildPurchaseLineItems(
    companyId,
    payload.items,
    payload.discountPaise || 0
  );

  const purchase = await Purchase.create({
    companyId,
    supplierId: supplier._id,
    warehouseId: warehouse._id,
    poNumber,
    expectedDeliveryDate: payload.expectedDeliveryDate || null,
    items: totals.items,
    subtotalPaise: totals.subtotalPaise,
    taxTotalPaise: totals.taxTotalPaise,
    discountPaise: totals.discountPaise,
    grandTotalPaise: totals.grandTotalPaise,
    status: payload.status || 'draft',
    notes: payload.notes || '',
    createdBy: actorId,
  });

  await AuditLog.create({
    companyId,
    actorId,
    action: 'purchase.create',
    resource: 'purchases',
    resourceId: purchase._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  const populated = await Purchase.findById(purchase._id)
    .populate('supplierId', '_id name code')
    .populate('warehouseId', '_id name code')
    .lean();

  return formatPurchase(populated);
}

async function updatePurchase(
  companyId,
  actorId,
  purchaseId,
  payload,
  context = {}
) {
  const purchase = await Purchase.findOne({ _id: purchaseId, companyId });
  if (!purchase) {
    throw new ApiError(404, 'Purchase order not found');
  }

  if (!['draft', 'pending_approval'].includes(purchase.status)) {
    throw new ApiError(
      409,
      `Purchase order in status '${purchase.status}' cannot be edited`
    );
  }

  if (payload.supplierId) {
    const supplier = await Supplier.findOne({
      _id: payload.supplierId,
      companyId,
      status: 'active',
    }).lean();
    if (!supplier) throw new ApiError(404, 'Active supplier not found');
    purchase.supplierId = supplier._id;
  }

  if (payload.warehouseId) {
    const warehouse = await Warehouse.findOne({
      _id: payload.warehouseId,
      companyId,
      status: 'active',
    }).lean();
    if (!warehouse) throw new ApiError(404, 'Active warehouse not found');
    purchase.warehouseId = warehouse._id;
  }

  if (payload.items) {
    const discount =
      payload.discountPaise !== undefined
        ? payload.discountPaise
        : purchase.discountPaise;
    const totals = await buildPurchaseLineItems(
      companyId,
      payload.items,
      discount
    );
    purchase.items = totals.items;
    purchase.subtotalPaise = totals.subtotalPaise;
    purchase.taxTotalPaise = totals.taxTotalPaise;
    purchase.discountPaise = totals.discountPaise;
    purchase.grandTotalPaise = totals.grandTotalPaise;
  } else if (payload.discountPaise !== undefined) {
    if (payload.discountPaise > purchase.subtotalPaise + purchase.taxTotalPaise) {
      throw new ApiError(400, 'Discount cannot exceed purchase order total');
    }
    purchase.discountPaise = payload.discountPaise;
    purchase.grandTotalPaise =
      purchase.subtotalPaise + purchase.taxTotalPaise - payload.discountPaise;
  }

  if (payload.expectedDeliveryDate !== undefined) {
    purchase.expectedDeliveryDate = payload.expectedDeliveryDate || null;
  }
  if (payload.notes !== undefined) purchase.notes = payload.notes;
  if (payload.status !== undefined) purchase.status = payload.status;

  await purchase.save();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'purchase.update',
    resource: 'purchases',
    resourceId: purchase._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  const populated = await Purchase.findById(purchase._id)
    .populate('supplierId', '_id name code')
    .populate('warehouseId', '_id name code')
    .lean();

  return formatPurchase(populated);
}

async function approvePurchase(companyId, actorId, purchaseId, context = {}) {
  const purchase = await Purchase.findOne({ _id: purchaseId, companyId });
  if (!purchase) {
    throw new ApiError(404, 'Purchase order not found');
  }

  if (!['draft', 'pending_approval'].includes(purchase.status)) {
    throw new ApiError(
      409,
      `Purchase order in status '${purchase.status}' cannot be approved`
    );
  }

  purchase.status = 'approved';
  purchase.approvedBy = actorId;
  purchase.approvedAt = new Date();
  await purchase.save();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'purchase.approve',
    resource: 'purchases',
    resourceId: purchase._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  const populated = await Purchase.findById(purchase._id)
    .populate('supplierId', '_id name code')
    .populate('warehouseId', '_id name code')
    .lean();

  return formatPurchase(populated);
}

async function receivePurchase(
  companyId,
  actorId,
  purchaseId,
  payload,
  context = {}
) {
  if (payload.idempotencyKey) {
    const existingGrn = await GoodsReceipt.findOne({
      companyId,
      idempotencyKey: payload.idempotencyKey,
    }).lean();
    if (existingGrn) {
      throw new ApiError(409, 'Duplicate goods receipt detected');
    }
  }

  return runInTransaction(async (session) => {
    const purchase = await Purchase.findOne(
      { _id: purchaseId, companyId },
      null,
      sessionOptions(session)
    );
    if (!purchase) {
      throw new ApiError(404, 'Purchase order not found');
    }

    if (!['approved', 'ordered', 'partially_received'].includes(purchase.status)) {
      throw new ApiError(
        409,
        `Purchase order must be approved before receiving goods (current status: '${purchase.status}')`
      );
    }

    const warehouse = await Warehouse.findOne(
      { _id: purchase.warehouseId, companyId, status: 'active' },
      null,
      sessionOptions(session)
    ).lean();
    if (!warehouse) {
      throw new ApiError(404, 'Target warehouse is inactive or unavailable');
    }

    const previousSnapshot = {
      items: purchase.items.map((item) => item.toObject()),
      status: purchase.status,
      supplierBillNumber: purchase.supplierBillNumber || '',
      supplierBillDate: purchase.supplierBillDate || null,
    };

    const poItemMap = new Map(
      purchase.items.map((item) => [item.productId.toString(), item])
    );
    const products = await Product.find(
      { _id: { $in: Array.from(poItemMap.keys()) }, companyId },
      null,
      sessionOptions(session)
    ).lean();
    const productMap = new Map(products.map((p) => [p._id.toString(), p]));

    const grnItems = [];
    let totalAmountPaise = 0;

    for (const reqItem of payload.items) {
      const poItem = poItemMap.get(reqItem.productId);
      if (!poItem) {
        throw new ApiError(
          400,
          `Product ${reqItem.productId} is not part of this purchase order`
        );
      }

      const remainingQty = poItem.orderedQty - poItem.receivedQty;
      if (reqItem.receivedQty > remainingQty) {
        throw new ApiError(
          409,
          `Cannot receive ${reqItem.receivedQty} of ${poItem.sku}; only ${remainingQty} remaining`
        );
      }

      const acceptedQty =
        reqItem.acceptedQty !== undefined
          ? reqItem.acceptedQty
          : reqItem.receivedQty - (reqItem.rejectedQty || 0);
      const rejectedQty =
        reqItem.rejectedQty !== undefined
          ? reqItem.rejectedQty
          : reqItem.receivedQty - acceptedQty;

      if (
        acceptedQty < 0 ||
        rejectedQty < 0 ||
        acceptedQty + rejectedQty !== reqItem.receivedQty
      ) {
        throw new ApiError(
          400,
          `Accepted (${acceptedQty}) + rejected (${rejectedQty}) must equal receivedQty (${reqItem.receivedQty})`
        );
      }

      const lineTotalPaise = acceptedQty * poItem.unitCostPaise;
      totalAmountPaise += lineTotalPaise;

      grnItems.push({
        productId: poItem.productId,
        productName: poItem.productName,
        sku: poItem.sku,
        receivedQty: reqItem.receivedQty,
        acceptedQty,
        rejectedQty,
        unitCostPaise: poItem.unitCostPaise,
        lineTotalPaise,
      });

      poItem.receivedQty += reqItem.receivedQty;
    }

    const allReceived = purchase.items.every(
      (item) => item.receivedQty >= item.orderedQty
    );
    const nextStatus = allReceived ? 'received' : 'partially_received';

    // Atomically claim the PO state transition using optimistic version locking
    const claimedPurchase = await Purchase.findOneAndUpdate(
      {
        _id: purchase._id,
        companyId,
        __v: purchase.__v,
        status: { $in: ['approved', 'ordered', 'partially_received'] },
      },
      {
        $set: {
          items: purchase.items.map((item) => item.toObject()),
          status: nextStatus,
          ...(payload.supplierBillNumber && {
            supplierBillNumber: payload.supplierBillNumber,
          }),
          ...(payload.supplierBillDate && {
            supplierBillDate: payload.supplierBillDate,
          }),
        },
        $inc: { __v: 1 },
      },
      { new: true, ...sessionOptions(session) }
    );

    if (!claimedPurchase) {
      throw new ApiError(
        409,
        'Purchase order was modified concurrently; please reload and retry'
      );
    }

    const grnNumber = `GRN-${Date.now().toString().slice(-6)}-${generateRandomToken(2).toUpperCase()}`;
    let grn = null;
    const appliedDeltas = [];

    try {
      const [createdGrn] = await GoodsReceipt.create(
        [
          {
            companyId,
            purchaseId: purchase._id,
            supplierId: purchase.supplierId,
            warehouseId: purchase.warehouseId,
            grnNumber,
            supplierBillNumber: payload.supplierBillNumber || '',
            supplierBillDate: payload.supplierBillDate || null,
            items: grnItems,
            totalAmountPaise,
            status: 'completed',
            receivedBy: actorId,
            notes: payload.notes || '',
            ...(payload.idempotencyKey && {
              idempotencyKey: payload.idempotencyKey,
            }),
          },
        ],
        sessionOptions(session)
      );
      grn = createdGrn;

      const movementsToCreate = [];
      for (const grnItem of grnItems) {
        if (grnItem.acceptedQty <= 0) continue;
        const product = productMap.get(grnItem.productId.toString());
        if (!product) continue;

        const stockResult = await applyAtomicInventoryDelta({
          companyId,
          product,
          warehouse,
          delta: grnItem.acceptedQty,
          allowNegativeInventory: false,
          session,
        });
        appliedDeltas.push({ product, delta: grnItem.acceptedQty });

        movementsToCreate.push({
          companyId,
          productId: product._id,
          warehouseId: warehouse._id,
          type: 'purchase_receipt',
          quantityDelta: grnItem.acceptedQty,
          balanceBefore: stockResult.balanceBefore,
          balanceAfter: stockResult.balanceAfter,
          unitCostPaise: grnItem.unitCostPaise,
          referenceType: 'GoodsReceipt',
          referenceId: grn._id,
          reason: `Goods receipt ${grnNumber} for ${purchase.poNumber}`,
          notes: payload.notes || '',
          performedBy: actorId,
          status: 'committed',
        });
      }

      if (movementsToCreate.length > 0) {
        await StockMovement.insertMany(
          movementsToCreate,
          sessionOptions(session)
        );
      }

      await AuditLog.create(
        [
          {
            companyId,
            actorId,
            action: 'purchase.receive',
            resource: 'goods_receipts',
            resourceId: grn._id,
            status: 'success',
            ipAddress: context.ipAddress || '',
            userAgent: context.userAgent || '',
            metadata: {
              purchaseId: purchase._id.toString(),
              poNumber: purchase.poNumber,
              grnNumber,
            },
          },
        ],
        sessionOptions(session)
      );

      return {
        purchase: formatPurchase(claimedPurchase.toObject()),
        goodsReceipt: {
          id: grn._id.toString(),
          grnNumber: grn.grnNumber,
          totalAmountPaise: grn.totalAmountPaise,
          items: grn.items,
        },
      };
    } catch (error) {
      if (!session) {
        for (const entry of appliedDeltas.reverse()) {
          await applyAtomicInventoryDelta({
            companyId,
            product: entry.product,
            warehouse,
            delta: -entry.delta,
            allowNegativeInventory: true,
            session: null,
          }).catch(() => {});
        }
        if (grn) {
          await StockMovement.deleteMany({ companyId, referenceId: grn._id }).catch(() => {});
          await GoodsReceipt.deleteOne({ _id: grn._id, companyId }).catch(() => {});
        }
        await Purchase.updateOne(
          { _id: purchase._id, companyId },
          {
            $set: {
              items: previousSnapshot.items,
              status: previousSnapshot.status,
              supplierBillNumber: previousSnapshot.supplierBillNumber,
              supplierBillDate: previousSnapshot.supplierBillDate,
            },
          }
        ).catch(() => {});
      }
      throw error;
    }
  });
}

async function cancelPurchase(
  companyId,
  actorId,
  purchaseId,
  reason = '',
  context = {}
) {
  const purchase = await Purchase.findOne({ _id: purchaseId, companyId });
  if (!purchase) {
    throw new ApiError(404, 'Purchase order not found');
  }

  if (['partially_received', 'received'].includes(purchase.status)) {
    throw new ApiError(
      409,
      'Cannot cancel a purchase order that has already received goods'
    );
  }
  if (purchase.status === 'cancelled') {
    throw new ApiError(409, 'Purchase order is already cancelled');
  }

  purchase.status = 'cancelled';
  purchase.cancelledAt = new Date();
  purchase.cancelReason = reason || 'Cancelled';
  await purchase.save();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'purchase.cancel',
    resource: 'purchases',
    resourceId: purchase._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return formatPurchase(purchase.toObject());
}

module.exports = {
  listPurchases,
  getPurchaseById,
  createPurchase,
  updatePurchase,
  approvePurchase,
  receivePurchase,
  cancelPurchase,
};
