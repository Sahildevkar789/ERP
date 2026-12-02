const ApiError = require('../../utils/ApiError');
const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const expenseService = require('./expense.service');

function getRequestContext(req) {
  return {
    ipAddress: req.ip || '',
    userAgent: req.get('user-agent') || '',
  };
}

const list = asyncHandler(async (req, res) => {
  const data = await expenseService.listExpenses(req.user.companyId, req.query);
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Expenses fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const expense = await expenseService.createExpense(
    req.user.companyId,
    req.user.userId,
    req.body,
    getRequestContext(req)
  );
  res
    .status(201)
    .json(new ApiResponse(201, { expense }, 'Expense recorded successfully'));
});

const update = asyncHandler(async (req, res) => {
  const expense = await expenseService.updateExpense(
    req.user.companyId,
    req.user.userId,
    req.params.id,
    req.body,
    getRequestContext(req)
  );
  res
    .status(200)
    .json(new ApiResponse(200, { expense }, 'Expense updated successfully'));
});

const exportCsv = asyncHandler(async (req, res) => {
  const csv = await expenseService.exportExpensesCsv(
    req.user.companyId,
    req.query
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="retailflow-expenses.csv"'
  );
  res.status(200).send(csv);
});

const uploadAttachment = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'Attachment file is required');
  }
  const attachmentUrl = `/uploads/expenses/${req.file.filename}`;
  res
    .status(201)
    .json(
      new ApiResponse(201, { attachmentUrl }, 'Attachment uploaded successfully')
    );
});

module.exports = {
  list,
  create,
  update,
  exportCsv,
  uploadAttachment,
};
