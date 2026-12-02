const ApiError = require('../../utils/ApiError');
const { generateRandomToken } = require('../../utils/crypto');
const { toCsv } = require('../../utils/csv');
const { Expense, AuditLog } = require('../../models');

function formatExpense(e) {
  const recorder =
    e.recordedBy && typeof e.recordedBy === 'object' && e.recordedBy._id
      ? { id: e.recordedBy._id.toString(), name: e.recordedBy.name }
      : null;

  return {
    id: e._id.toString(),
    companyId: e.companyId.toString(),
    expenseNumber: e.expenseNumber,
    category: e.category,
    title: e.title,
    description: e.description || '',
    amountPaise: e.amountPaise,
    expenseDate: e.expenseDate,
    paymentMethod: e.paymentMethod,
    vendorName: e.vendorName || '',
    attachmentUrl: e.attachmentUrl || '',
    status: e.status,
    recordedBy: recorder,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}

function buildExpenseFilter(companyId, query = {}) {
  const filter = { companyId };
  if (query.category) filter.category = query.category;
  if (query.status) filter.status = query.status;
  if (query.startDate || query.endDate) {
    filter.expenseDate = {};
    if (query.startDate) filter.expenseDate.$gte = new Date(query.startDate);
    if (query.endDate) filter.expenseDate.$lte = new Date(query.endDate);
  }
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { title: { $regex: escaped, $options: 'i' } },
      { expenseNumber: { $regex: escaped, $options: 'i' } },
      { vendorName: { $regex: escaped, $options: 'i' } },
    ];
  }
  return filter;
}

async function listExpenses(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = buildExpenseFilter(companyId, query);

  const [expenses, total, allMatching] = await Promise.all([
    Expense.find(filter)
      .populate('recordedBy', '_id name')
      .sort({ expenseDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Expense.countDocuments(filter),
    Expense.find({
      ...filter,
      status: { $in: ['approved', 'paid'] },
    })
      .select('amountPaise')
      .lean(),
  ]);

  const totalApprovedPaise = allMatching.reduce(
    (sum, item) => sum + (item.amountPaise || 0),
    0
  );

  return {
    expenses: expenses.map(formatExpense),
    summary: {
      totalApprovedPaise,
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function createExpense(companyId, actorId, payload, context = {}) {
  const expenseNumber = `EXP-${Date.now().toString().slice(-6)}-${generateRandomToken(2).toUpperCase()}`;

  const expense = await Expense.create({
    companyId,
    expenseNumber,
    category: payload.category,
    title: payload.title,
    description: payload.description || '',
    amountPaise: payload.amountPaise,
    expenseDate: payload.expenseDate ? new Date(payload.expenseDate) : new Date(),
    paymentMethod: payload.paymentMethod || 'bank_transfer',
    vendorName: payload.vendorName || '',
    attachmentUrl: payload.attachmentUrl || '',
    status: payload.status || 'approved',
    recordedBy: actorId,
    approvedBy:
      payload.status === 'approved' || payload.status === 'paid'
        ? actorId
        : null,
  });

  await AuditLog.create({
    companyId,
    actorId,
    action: 'expense.create',
    resource: 'expenses',
    resourceId: expense._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  const populated = await Expense.findById(expense._id)
    .populate('recordedBy', '_id name')
    .lean();

  return formatExpense(populated);
}

async function updateExpense(
  companyId,
  actorId,
  expenseId,
  payload,
  context = {}
) {
  const expense = await Expense.findOne({ _id: expenseId, companyId });
  if (!expense) {
    throw new ApiError(404, 'Expense not found');
  }

  const fields = [
    'title',
    'category',
    'amountPaise',
    'paymentMethod',
    'vendorName',
    'description',
    'attachmentUrl',
    'status',
  ];

  for (const field of fields) {
    if (payload[field] !== undefined) {
      expense[field] = payload[field];
    }
  }
  if (payload.expenseDate) {
    expense.expenseDate = new Date(payload.expenseDate);
  }
  if (
    (payload.status === 'approved' || payload.status === 'paid') &&
    !expense.approvedBy
  ) {
    expense.approvedBy = actorId;
  }

  await expense.save();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'expense.update',
    resource: 'expenses',
    resourceId: expense._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  const populated = await Expense.findById(expense._id)
    .populate('recordedBy', '_id name')
    .lean();

  return formatExpense(populated);
}

async function exportExpensesCsv(companyId, query = {}) {
  const filter = buildExpenseFilter(companyId, query);
  const rows = await Expense.find(filter).sort({ expenseDate: -1 }).lean();

  const headers = [
    'expenseNumber',
    'title',
    'category',
    'amountPaise',
    'expenseDate',
    'paymentMethod',
    'vendorName',
    'status',
    'description',
  ];

  const mapped = rows.map((r) => ({
    expenseNumber: r.expenseNumber,
    title: r.title,
    category: r.category,
    amountPaise: r.amountPaise,
    expenseDate: new Date(r.expenseDate).toISOString().slice(0, 10),
    paymentMethod: r.paymentMethod,
    vendorName: r.vendorName || '',
    status: r.status,
    description: r.description || '',
  }));

  return toCsv(headers, mapped);
}

module.exports = {
  listExpenses,
  createExpense,
  updateExpense,
  exportExpensesCsv,
};
