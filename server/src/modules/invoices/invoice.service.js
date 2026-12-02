const PDFDocument = require('pdfkit');
const ApiError = require('../../utils/ApiError');
const { Invoice, Company, Payment } = require('../../models');

function sanitizePdfText(value) {
  return String(value ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

function formatCurrencyForPdf(paise = 0, currency = 'INR') {
  const amount = (Number(paise || 0) / 100).toFixed(2);
  return `${currency} ${amount}`;
}

function formatInvoice(inv, company = null) {
  const order =
    inv.orderId && typeof inv.orderId === 'object' && inv.orderId._id
      ? {
          id: inv.orderId._id.toString(),
          orderNumber: inv.orderId.orderNumber,
          channel: inv.orderId.channel,
        }
      : null;

  const companyDetails =
    inv.companySnapshot && inv.companySnapshot.name
      ? inv.companySnapshot
      : company
        ? {
            name: company.name,
            email: company.email || '',
            phone: company.phone || '',
            gstin: company.gstin || '',
            address: [
              company.address?.line1,
              company.address?.city,
              company.address?.state,
              company.address?.postalCode,
            ]
              .filter(Boolean)
              .join(', '),
            currency: company.currency || 'INR',
          }
        : { name: 'RetailFlow ERP', currency: 'INR' };

  return {
    id: inv._id.toString(),
    companyId: inv.companyId.toString(),
    invoiceNumber: inv.invoiceNumber,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    orderId: order ? order.id : inv.orderId?.toString(),
    order,
    customerId: inv.customerId?.toString(),
    customerSnapshot: inv.customerSnapshot,
    companySnapshot: companyDetails,
    items: inv.items || [],
    subtotalPaise: inv.subtotalPaise,
    discountTotalPaise: inv.discountTotalPaise,
    taxTotalPaise: inv.taxTotalPaise,
    grandTotalPaise: inv.grandTotalPaise,
    amountPaidPaise: inv.amountPaidPaise,
    balanceDuePaise: inv.balanceDuePaise,
    status: inv.status,
    createdAt: inv.createdAt,
  };
}

async function listInvoices(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId };
  if (query.status) filter.status = query.status;
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { invoiceNumber: { $regex: escaped, $options: 'i' } },
      { 'customerSnapshot.name': { $regex: escaped, $options: 'i' } },
    ];
  }

  const [invoices, total, company] = await Promise.all([
    Invoice.find(filter)
      .populate('orderId', '_id orderNumber channel')
      .sort({ issueDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
    Company.findById(companyId).lean(),
  ]);

  return {
    invoices: invoices.map((inv) => formatInvoice(inv, company)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getInvoiceById(companyId, invoiceId) {
  const [invoice, company] = await Promise.all([
    Invoice.findOne({ _id: invoiceId, companyId })
      .populate('orderId', '_id orderNumber channel status paymentStatus')
      .lean(),
    Company.findById(companyId).lean(),
  ]);

  if (!invoice) {
    throw new ApiError(404, 'Invoice not found');
  }

  const payments = await Payment.find({
    companyId,
    $or: [{ invoiceId: invoice._id }, { orderId: invoice.orderId?._id }],
  })
    .sort({ paidAt: -1 })
    .lean();

  return {
    invoice: formatInvoice(invoice, company),
    payments: payments.map((p) => ({
      id: p._id.toString(),
      paymentNumber: p.paymentNumber,
      type: p.type || 'payment',
      method: p.method,
      amountPaise: p.amountPaise,
      status: p.status,
      paidAt: p.paidAt,
    })),
  };
}

async function generateInvoicePdfBuffer(companyId, invoiceId) {
  const { invoice } = await getInvoiceById(companyId, invoiceId);
  const currency = invoice.companySnapshot?.currency || 'INR';

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 45, size: 'A4' });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), invoice }));
    doc.on('error', reject);

    // Header
    doc
      .fontSize(20)
      .font('Helvetica-Bold')
      .text(sanitizePdfText(invoice.companySnapshot.name), { align: 'left' });

    doc.fontSize(9).font('Helvetica').fillColor('#475569');
    if (invoice.companySnapshot.address) {
      doc.text(sanitizePdfText(invoice.companySnapshot.address));
    }
    if (invoice.companySnapshot.phone || invoice.companySnapshot.email) {
      doc.text(
        sanitizePdfText(
          `${invoice.companySnapshot.phone || ''}  ${invoice.companySnapshot.email || ''}`.trim()
        )
      );
    }
    if (invoice.companySnapshot.gstin) {
      doc.text(`GSTIN: ${sanitizePdfText(invoice.companySnapshot.gstin)}`);
    }

    doc.moveDown(1);
    doc
      .fillColor('#0f172a')
      .fontSize(14)
      .font('Helvetica-Bold')
      .text(`TAX INVOICE: ${sanitizePdfText(invoice.invoiceNumber)}`);

    doc.fontSize(9).font('Helvetica').fillColor('#334155');
    doc.text(
      `Issue Date: ${new Date(invoice.issueDate).toISOString().slice(0, 10)}`
    );
    doc.text(`Status: ${sanitizePdfText(invoice.status).toUpperCase()}`);
    if (invoice.order?.orderNumber) {
      doc.text(`Order Ref: ${sanitizePdfText(invoice.order.orderNumber)}`);
    }

    doc.moveDown(0.8);
    doc.fontSize(10).font('Helvetica-Bold').text('Bill To:');
    doc.fontSize(9).font('Helvetica');
    doc.text(sanitizePdfText(invoice.customerSnapshot.name));
    if (invoice.customerSnapshot.phone) {
      doc.text(`Phone: ${sanitizePdfText(invoice.customerSnapshot.phone)}`);
    }
    if (invoice.customerSnapshot.email) {
      doc.text(`Email: ${sanitizePdfText(invoice.customerSnapshot.email)}`);
    }
    if (invoice.customerSnapshot.gstin) {
      doc.text(`GSTIN: ${sanitizePdfText(invoice.customerSnapshot.gstin)}`);
    }
    if (invoice.customerSnapshot.address) {
      doc.text(sanitizePdfText(invoice.customerSnapshot.address));
    }

    doc.moveDown(1);

    // Table header
    const startY = doc.y;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a');
    doc.text('Item', 45, startY, { width: 190 });
    doc.text('SKU', 240, startY, { width: 70 });
    doc.text('Qty', 315, startY, { width: 40, align: 'right' });
    doc.text('Unit Price', 360, startY, { width: 80, align: 'right' });
    doc.text('Total', 450, startY, { width: 100, align: 'right' });

    doc
      .moveTo(45, startY + 14)
      .lineTo(550, startY + 14)
      .strokeColor('#cbd5e1')
      .stroke();

    let y = startY + 22;
    doc.font('Helvetica').fontSize(9).fillColor('#1e293b');

    for (const item of invoice.items) {
      if (y > 720) {
        doc.addPage();
        y = 50;
      }
      doc.text(sanitizePdfText(item.productName), 45, y, { width: 190 });
      doc.text(sanitizePdfText(item.sku), 240, y, { width: 70 });
      doc.text(String(item.quantity), 315, y, { width: 40, align: 'right' });
      doc.text(formatCurrencyForPdf(item.unitPricePaise, currency), 360, y, {
        width: 80,
        align: 'right',
      });
      doc.text(formatCurrencyForPdf(item.lineTotalPaise, currency), 450, y, {
        width: 100,
        align: 'right',
      });
      y += 20;
    }

    doc
      .moveTo(45, y + 4)
      .lineTo(550, y + 4)
      .strokeColor('#cbd5e1')
      .stroke();

    y += 14;
    const summaryRows = [
      ['Subtotal', formatCurrencyForPdf(invoice.subtotalPaise, currency)],
      ['Discount', `-${formatCurrencyForPdf(invoice.discountTotalPaise, currency)}`],
      ['Tax', formatCurrencyForPdf(invoice.taxTotalPaise, currency)],
      ['Grand Total', formatCurrencyForPdf(invoice.grandTotalPaise, currency)],
      ['Amount Paid', formatCurrencyForPdf(invoice.amountPaidPaise, currency)],
      ['Balance Due', formatCurrencyForPdf(invoice.balanceDuePaise, currency)],
    ];

    summaryRows.forEach(([label, val], idx) => {
      doc.font(idx >= 3 ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
      doc.text(label, 350, y, { width: 95, align: 'right' });
      doc.text(val, 450, y, { width: 100, align: 'right' });
      y += 16;
    });

    doc.end();
  });
}

module.exports = {
  listInvoices,
  getInvoiceById,
  generateInvoicePdfBuffer,
};
