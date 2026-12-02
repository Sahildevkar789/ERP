const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const invoiceService = require('./invoice.service');

const list = asyncHandler(async (req, res) => {
  const data = await invoiceService.listInvoices(
    req.user.companyId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Invoices fetched successfully'));
});

const getById = asyncHandler(async (req, res) => {
  const data = await invoiceService.getInvoiceById(
    req.user.companyId,
    req.params.id
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Invoice fetched successfully'));
});

const generatePdf = asyncHandler(async (req, res) => {
  const { buffer, invoice } = await invoiceService.generateInvoicePdfBuffer(
    req.user.companyId,
    req.params.id
  );

  const safeFilename = String(invoice.invoiceNumber || 'invoice').replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="invoice-${safeFilename}.pdf"`
  );
  res.status(200).send(buffer);
});

module.exports = {
  list,
  getById,
  generatePdf,
};
