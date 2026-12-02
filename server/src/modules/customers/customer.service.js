const ApiError = require('../../utils/ApiError');
const { generateRandomToken } = require('../../utils/crypto');
const { Customer, Order, AuditLog } = require('../../models');

function formatCustomer(c) {
  return {
    id: c._id.toString(),
    companyId: c.companyId.toString(),
    name: c.name,
    customerCode: c.customerCode,
    type: c.type,
    email: c.email || '',
    phone: c.phone || '',
    address: c.address || {},
    gstin: c.gstin || '',
    creditLimitPaise: c.creditLimitPaise || 0,
    outstandingBalancePaise: c.outstandingBalancePaise || 0,
    totalSpentPaise: c.totalSpentPaise || 0,
    orderCount: c.orderCount || 0,
    notes: c.notes || '',
    status: c.status,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

async function listCustomers(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId };
  if (query.status) filter.status = query.status;
  if (query.type) filter.type = query.type;
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { customerCode: { $regex: escaped, $options: 'i' } },
      { phone: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
    ];
  }

  const [customers, total] = await Promise.all([
    Customer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Customer.countDocuments(filter),
  ]);

  return {
    customers: customers.map(formatCustomer),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getCustomerById(companyId, customerId) {
  const customer = await Customer.findOne({ _id: customerId, companyId }).lean();
  if (!customer) {
    throw new ApiError(404, 'Customer not found');
  }

  const orders = await Order.find({ companyId, customerId })
    .sort({ orderDate: -1 })
    .limit(50)
    .select(
      'orderNumber channel grandTotalPaise paidAmountPaise paymentStatus status orderDate items'
    )
    .lean();

  const nonCancelledOrders = orders.filter((o) => o.status !== 'cancelled');
  const computedTotalSpentPaise = nonCancelledOrders.reduce(
    (sum, o) => sum + (o.paidAmountPaise || 0),
    0
  );
  const computedOutstandingPaise = nonCancelledOrders.reduce(
    (sum, o) => sum + Math.max(0, (o.grandTotalPaise || 0) - (o.paidAmountPaise || 0)),
    0
  );

  return {
    customer: {
      ...formatCustomer(customer),
      totalSpentPaise: computedTotalSpentPaise,
      outstandingBalancePaise: computedOutstandingPaise,
      orderCount: nonCancelledOrders.length,
    },
    orders: orders.map((o) => ({
      id: o._id.toString(),
      orderNumber: o.orderNumber,
      channel: o.channel,
      itemCount: o.items?.length || 0,
      grandTotalPaise: o.grandTotalPaise,
      paidAmountPaise: o.paidAmountPaise,
      paymentStatus: o.paymentStatus,
      status: o.status,
      orderDate: o.orderDate,
    })),
  };
}

async function createCustomer(companyId, actorId, payload, context = {}) {
  const customerCode = (
    payload.customerCode || `CUST-${generateRandomToken(3).toUpperCase()}`
  ).toUpperCase();

  const existing = await Customer.findOne({ companyId, customerCode }).lean();
  if (existing) {
    throw new ApiError(409, `Customer code '${customerCode}' already exists`);
  }

  const customer = await Customer.create({
    companyId,
    name: payload.name,
    customerCode,
    type: payload.type || 'retail',
    email: payload.email || '',
    phone: payload.phone || '',
    address: payload.address || {},
    gstin: payload.gstin || '',
    creditLimitPaise: payload.creditLimitPaise || 0,
    notes: payload.notes || '',
    status: payload.status || 'active',
  });

  await AuditLog.create({
    companyId,
    actorId,
    action: 'customer.create',
    resource: 'customers',
    resourceId: customer._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return formatCustomer(customer.toObject());
}

async function updateCustomer(
  companyId,
  actorId,
  customerId,
  payload,
  context = {}
) {
  const customer = await Customer.findOne({ _id: customerId, companyId });
  if (!customer) {
    throw new ApiError(404, 'Customer not found');
  }

  const fields = [
    'name',
    'type',
    'email',
    'phone',
    'gstin',
    'creditLimitPaise',
    'notes',
    'status',
  ];
  for (const field of fields) {
    if (payload[field] !== undefined) {
      customer[field] = payload[field];
    }
  }
  if (payload.address) {
    customer.address = {
      ...customer.address.toObject(),
      ...payload.address,
    };
  }

  await customer.save();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'customer.update',
    resource: 'customers',
    resourceId: customer._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return formatCustomer(customer.toObject());
}

module.exports = {
  listCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
};
