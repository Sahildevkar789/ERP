const mongoose = require('mongoose');
const ApiError = require('../../utils/ApiError');
const { runInTransaction, sessionOptions } = require('../../utils/transaction');
const { Warehouse, User, Inventory, AuditLog } = require('../../models');

function formatWarehouse(w, stockStat = null) {
  const manager =
    w.managerId && typeof w.managerId === 'object' && w.managerId._id
      ? {
          id: w.managerId._id.toString(),
          name: w.managerId.name,
          email: w.managerId.email,
        }
      : null;

  return {
    id: w._id.toString(),
    companyId: w.companyId.toString(),
    name: w.name,
    code: w.code,
    type: w.type,
    managerId: manager ? manager.id : w.managerId?.toString() || null,
    manager,
    phone: w.phone || '',
    contactEmail: w.contactEmail || '',
    address: w.address || {},
    isDefault: Boolean(w.isDefault),
    status: w.status,
    skuCount: stockStat?.skuCount || 0,
    totalUnits: stockStat?.totalUnits || 0,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}

async function assertCompanyManager(companyId, managerId) {
  if (!managerId) return null;
  const user = await User.findOne({
    _id: managerId,
    companyId,
    status: 'active',
  }).lean();
  if (!user) {
    throw new ApiError(404, 'Assigned manager not found in your company');
  }
  return user;
}

async function listWarehouses(companyId, query = {}) {
  const filter = { companyId };
  if (query.status) {
    filter.status = query.status;
  }
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { code: { $regex: escaped, $options: 'i' } },
      { 'address.city': { $regex: escaped, $options: 'i' } },
    ];
  }

  const tenantObjectId = new mongoose.Types.ObjectId(companyId);

  const [warehouses, stockStats] = await Promise.all([
    Warehouse.find(filter)
      .populate('managerId', '_id name email')
      .sort({ isDefault: -1, createdAt: -1 })
      .lean(),
    Inventory.aggregate([
      { $match: { companyId: tenantObjectId, status: 'active' } },
      {
        $group: {
          _id: '$warehouseId',
          skuCount: { $sum: 1 },
          totalUnits: { $sum: '$quantityOnHand' },
        },
      },
    ]),
  ]);

  const statsMap = new Map(
    stockStats.map((s) => [s._id.toString(), s])
  );

  return {
    warehouses: warehouses.map((w) =>
      formatWarehouse(w, statsMap.get(w._id.toString()))
    ),
  };
}

async function createWarehouse(companyId, actorId, payload, context = {}) {
  const existingCode = await Warehouse.findOne({
    companyId,
    code: payload.code.toUpperCase(),
  }).lean();
  if (existingCode) {
    throw new ApiError(409, `Warehouse code '${payload.code.toUpperCase()}' already exists`);
  }

  if (payload.managerId) {
    await assertCompanyManager(companyId, payload.managerId);
  }

  return runInTransaction(async (session) => {
    if (payload.isDefault) {
      await Warehouse.updateMany(
        { companyId, isDefault: true },
        { $set: { isDefault: false } },
        sessionOptions(session)
      );
    }

    const [warehouse] = await Warehouse.create(
      [
        {
          companyId,
          name: payload.name,
          code: payload.code.toUpperCase(),
          type: payload.type,
          managerId: payload.managerId || null,
          phone: payload.phone || '',
          contactEmail: payload.contactEmail || '',
          address: payload.address || {},
          isDefault: Boolean(payload.isDefault),
          status: payload.status || 'active',
        },
      ],
      sessionOptions(session)
    );

    await AuditLog.create(
      [
        {
          companyId,
          actorId,
          action: 'warehouse.create',
          resource: 'warehouses',
          resourceId: warehouse._id,
          status: 'success',
          ipAddress: context.ipAddress || '',
          userAgent: context.userAgent || '',
        },
      ],
      sessionOptions(session)
    );

    const populated = await Warehouse.findById(warehouse._id)
      .populate('managerId', '_id name email')
      .session(session || null)
      .lean();

    return formatWarehouse(populated);
  });
}

async function updateWarehouse(
  companyId,
  actorId,
  warehouseId,
  payload,
  context = {}
) {
  const warehouse = await Warehouse.findOne({ _id: warehouseId, companyId });
  if (!warehouse) {
    throw new ApiError(404, 'Warehouse not found');
  }

  if (payload.code && payload.code.toUpperCase() !== warehouse.code) {
    const duplicate = await Warehouse.findOne({
      companyId,
      code: payload.code.toUpperCase(),
      _id: { $ne: warehouseId },
    }).lean();
    if (duplicate) {
      throw new ApiError(409, `Warehouse code '${payload.code.toUpperCase()}' already exists`);
    }
    warehouse.code = payload.code.toUpperCase();
  }

  if (payload.managerId !== undefined) {
    if (payload.managerId) {
      await assertCompanyManager(companyId, payload.managerId);
    }
    warehouse.managerId = payload.managerId || null;
  }

  return runInTransaction(async (session) => {
    if (payload.isDefault) {
      await Warehouse.updateMany(
        { companyId, _id: { $ne: warehouseId }, isDefault: true },
        { $set: { isDefault: false } },
        sessionOptions(session)
      );
    }

    const fields = [
      'name',
      'type',
      'phone',
      'contactEmail',
      'isDefault',
      'status',
    ];
    for (const f of fields) {
      if (payload[f] !== undefined) {
        warehouse[f] = payload[f];
      }
    }
    if (payload.address) {
      warehouse.address = {
        ...warehouse.address.toObject(),
        ...payload.address,
      };
    }

    await warehouse.save(sessionOptions(session));

    await AuditLog.create(
      [
        {
          companyId,
          actorId,
          action: 'warehouse.update',
          resource: 'warehouses',
          resourceId: warehouse._id,
          status: 'success',
          ipAddress: context.ipAddress || '',
          userAgent: context.userAgent || '',
        },
      ],
      sessionOptions(session)
    );

    const populated = await Warehouse.findById(warehouse._id)
      .populate('managerId', '_id name email')
      .session(session || null)
      .lean();

    return formatWarehouse(populated);
  });
}

module.exports = {
  listWarehouses,
  createWarehouse,
  updateWarehouse,
};
