const ApiError = require('../../utils/ApiError');
const { generateRandomToken } = require('../../utils/crypto');
const { Supplier, Purchase, GoodsReceipt, AuditLog } = require('../../models');

function formatSupplier(s) {
  return {
    id: s._id.toString(),
    companyId: s.companyId.toString(),
    name: s.name,
    code: s.code,
    contactPerson: s.contactPerson || '',
    email: s.email || '',
    phone: s.phone,
    address: s.address || {},
    gstin: s.gstin || '',
    paymentTermsDays: s.paymentTermsDays ?? 30,
    notes: s.notes || '',
    status: s.status,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

async function listSuppliers(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId };
  if (query.status) filter.status = query.status;
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { code: { $regex: escaped, $options: 'i' } },
      { contactPerson: { $regex: escaped, $options: 'i' } },
      { phone: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
    ];
  }

  const [suppliers, total] = await Promise.all([
    Supplier.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Supplier.countDocuments(filter),
  ]);

  return {
    suppliers: suppliers.map(formatSupplier),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function createSupplier(companyId, actorId, payload, context = {}) {
  const code = (
    payload.code || `SUP-${generateRandomToken(3).toUpperCase()}`
  ).toUpperCase();

  const existing = await Supplier.findOne({ companyId, code }).lean();
  if (existing) {
    throw new ApiError(409, `Supplier code '${code}' already exists`);
  }

  const supplier = await Supplier.create({
    companyId,
    name: payload.name,
    code,
    contactPerson: payload.contactPerson || '',
    email: payload.email || '',
    phone: payload.phone,
    address: payload.address || {},
    gstin: payload.gstin || '',
    paymentTermsDays: payload.paymentTermsDays ?? 30,
    notes: payload.notes || '',
    status: payload.status || 'active',
  });

  await AuditLog.create({
    companyId,
    actorId,
    action: 'supplier.create',
    resource: 'suppliers',
    resourceId: supplier._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return formatSupplier(supplier.toObject());
}

async function updateSupplier(
  companyId,
  actorId,
  supplierId,
  payload,
  context = {}
) {
  const supplier = await Supplier.findOne({ _id: supplierId, companyId });
  if (!supplier) {
    throw new ApiError(404, 'Supplier not found');
  }

  if (payload.code && payload.code.toUpperCase() !== supplier.code) {
    const duplicate = await Supplier.findOne({
      companyId,
      code: payload.code.toUpperCase(),
      _id: { $ne: supplierId },
    }).lean();
    if (duplicate) {
      throw new ApiError(409, `Supplier code '${payload.code.toUpperCase()}' already exists`);
    }
    supplier.code = payload.code.toUpperCase();
  }

  const fields = [
    'name',
    'contactPerson',
    'email',
    'phone',
    'gstin',
    'paymentTermsDays',
    'notes',
    'status',
  ];
  for (const field of fields) {
    if (payload[field] !== undefined) {
      supplier[field] = payload[field];
    }
  }
  if (payload.address) {
    supplier.address = {
      ...supplier.address.toObject(),
      ...payload.address,
    };
  }

  await supplier.save();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'supplier.update',
    resource: 'suppliers',
    resourceId: supplier._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return formatSupplier(supplier.toObject());
}

async function deleteSupplier(companyId, actorId, supplierId, context = {}) {
  const supplier = await Supplier.findOne({ _id: supplierId, companyId });
  if (!supplier) {
    throw new ApiError(404, 'Supplier not found');
  }

  const [purchaseCount, receiptCount] = await Promise.all([
    Purchase.countDocuments({ companyId, supplierId }),
    GoodsReceipt.countDocuments({ companyId, supplierId }),
  ]);

  if (purchaseCount > 0 || receiptCount > 0) {
    throw new ApiError(
      409,
      'Supplier has linked purchase orders or goods receipts and cannot be deleted. Deactivate it instead.'
    );
  }

  await supplier.deleteOne();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'supplier.delete',
    resource: 'suppliers',
    resourceId: supplier._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });
}

module.exports = {
  listSuppliers,
  createSupplier,
  updateSupplier,
  deleteSupplier,
};
