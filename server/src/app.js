const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const swaggerUi = require('swagger-ui-express');

const env = require('./config/environment');
const corsOptions = require('./config/cors');
const swaggerSpec = require('./config/swagger');
const {
  getDbStatus,
  getTransactionCapability,
} = require('./config/database');
const { apiLimiter } = require('./middleware/rateLimiter');
const requestLogger = require('./middleware/requestLogger');
const sanitizeInput = require('./middleware/sanitize');
const notFoundHandler = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const ApiResponse = require('./utils/ApiResponse');

const authRoutes = require('./modules/auth/auth.routes');
const companyRoutes = require('./modules/companies/company.routes');
const dashboardRoutes = require('./modules/dashboard/dashboard.routes');
const notificationRoutes = require('./modules/notifications/notification.routes');
const categoryRoutes = require('./modules/categories/category.routes');
const productRoutes = require('./modules/products/product.routes');
const warehouseRoutes = require('./modules/warehouses/warehouse.routes');
const inventoryRoutes = require('./modules/inventory/inventory.routes');
const supplierRoutes = require('./modules/suppliers/supplier.routes');
const purchaseRoutes = require('./modules/purchases/purchase.routes');
const customerRoutes = require('./modules/customers/customer.routes');
const orderRoutes = require('./modules/orders/order.routes');
const posRoutes = require('./modules/pos/pos.routes');
const paymentRoutes = require('./modules/payments/payment.routes');
const invoiceRoutes = require('./modules/invoices/invoice.routes');
const expenseRoutes = require('./modules/expenses/expense.routes');
const reportRoutes = require('./modules/reports/report.routes');
const aiRoutes = require('./modules/ai/ai.routes');
const growthRoutes = require('./modules/growth/growth.routes');
const razorpayRoutes = require('./modules/razorpay/razorpay.routes');
const assistantRoutes = require('./modules/assistant/assistant.routes');

const app = express();

// Trust first reverse proxy (Render / Railway / Vercel) for accurate IP & secure cookies
app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(cors(corsOptions));
app.use(
  express.json({
    limit: '10kb',
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(cookieParser());
app.use(sanitizeInput);
app.use(requestLogger);

app.use(
  '/uploads',
  express.static(path.resolve(__dirname, '../uploads'), {
    dotfiles: 'deny',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
    },
  })
);

app.use('/api', apiLimiter);

/**
 * @openapi
 * /health:
 *   get:
 *     summary: Check backend API and database health
 *     tags: [System]
 *     responses:
 *       200:
 *         description: Service is healthy
 */
function healthCheckHandler(_req, res) {
  const txCapability = getTransactionCapability();
  const payload = {
    status: 'ok',
    service: 'retailflow-erp-server',
    environment: env.NODE_ENV,
    database: getDbStatus(),
    databaseTopology: txCapability.topology,
    transactionsSupported: txCapability.transactionsSupported,
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };

  res
    .status(200)
    .json(new ApiResponse(200, payload, 'RetailFlow ERP backend is healthy'));
}

app.get('/health', healthCheckHandler);
app.get('/api/v1/health', healthCheckHandler);

app.get('/api/v1/docs.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});
app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/companies', companyRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/categories', categoryRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/warehouses', warehouseRoutes);
app.use('/api/v1/inventory', inventoryRoutes);
app.use('/api/v1/suppliers', supplierRoutes);
app.use('/api/v1/purchases', purchaseRoutes);
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/pos', posRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/invoices', invoiceRoutes);
app.use('/api/v1/expenses', expenseRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/v1/growth', growthRoutes);
app.use('/api/v1/razorpay', razorpayRoutes);
app.use('/api/v1/assistant', assistantRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
