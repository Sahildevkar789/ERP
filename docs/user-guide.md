# RetailFlow ERP — User Guide & Portfolio Demo Script

## 1. Controlled Demo Environment & Credentials

After running `npm run seed:demo` in `server/`, an isolated demonstration tenant (`[DEMO] RetailFlow Flagship Store`, slug `demo-retailflow-store`) is provisioned with realistic categories, products, multi-warehouse stock, suppliers, goods receipts, customers, 18 days of sales orders/invoices/payments, expenses, and a low-stock alert.

> **Safety Note**: Demo records belong strictly to `demo-retailflow-store`. Customer accounts registered via `/register` never share collections or data with the demo tenant.

| Role | Email | Default Password (`DEMO_USER_PASSWORD`) | Intended Capabilities |
| --- | --- | --- | --- |
| **Company Admin** | `admin@demo.retailflow.local` | `Demo@12345` | Full access: users/roles, company settings, procurement approvals, POS, refunds, reports, AI insights |
| **Store Manager** | `manager@demo.retailflow.local` | `Demo@12345` | Products, inventory adjustments/transfers, PO receiving, POS, customers, reports |
| **Sales Executive (Cashier)** | `cashier@demo.retailflow.local` | `Demo@12345` | POS billing (`Quick POS`), customer creation, order & invoice lookup |

---

## 2. Core User Workflows

1. **Company Onboarding & RBAC (`/register`, `/users`, `/settings`)**
   - New organizations register on `/register`, creating an isolated company, 8 seeded RBAC roles, a default warehouse, and an admin user.
   - Admins invite cashiers, warehouse staff, or accountants under **Users & Roles**.
2. **Product Catalog & Categories (`/categories`, `/products`)**
   - Create hierarchical categories, add SKUs with integer pricing, GST tax slabs (`taxRateBps`), reorder levels, product images, and bulk CSV import/export.
3. **Multi-Warehouse Inventory (`/warehouses`, `/inventory`, `/stock-movements`)**
   - Maintain balances per warehouse, perform audited adjustments (`stock_in`, `stock_out`), execute atomic inter-warehouse transfers, and monitor low-stock notifications.
4. **Procurement (`/suppliers`, `/purchases`)**
   - Create a Draft or Pending Approval PO -> **Approve PO** (does not modify stock) -> **Receive Goods (GRN)** (increments warehouse stock, updates received quantities, appends `StockMovement`).
5. **Customers, POS Billing & Sales Orders (`/customers`, `/pos`, `/orders`)**
   - Fast cashier checkout at `/pos` with product/SKU/barcode search, real-time cart totals, customer selection, instant stock deduction, automatic invoice creation, and payment recording.
6. **Payments, Invoices & PDFs (`/payments`, `/invoices`)**
   - Record partial or split payments (`cash`, `upi`, `card`, `bank_transfer`), record authorized refunds, and download PDF invoices (`POST /api/v1/invoices/:id/generate-pdf`).
7. **Expenses, Business Reports & AI Insights (`/expenses`, `/reports`, `/ai-insights`)**
   - Track operational expenses with CSV export, analyze sales/profit reports across custom date ranges, and inspect FastAPI ML 7/30-day revenue forecasts and reorder alerts.

---

## 3. 3–5 Minute Portfolio Demonstration Script

1. **0:00 – 0:45 | Multi-Tenant Onboarding & Security**
   - Open `/login` and sign in as `admin@demo.retailflow.local` (`Demo@12345`).
   - Show the **Dashboard** KPIs, 7-day sales chart, top products, and low-stock bell notification. Mention `HttpOnly` JWT rotation, double-submit CSRF protection, and `companyId` tenant isolation.
2. **0:45 – 1:30 | Product Catalog & Multi-Warehouse Inventory**
   - Navigate to **Products** -> filter/search `DEMO-ALM-250` (`California Almonds 250g`), note integer paise pricing displayed cleanly as INR, and open **Inventory** & **Stock Movements** to highlight the immutable ledger.
3. **1:30 – 2:15 | Procurement Approval & Goods Receipt**
   - Open **Purchases** -> inspect the seeded PO/GRN, and optionally create + approve + receive a 2-unit restock order to show stock stays unchanged at approval and increases atomically only upon GRN receipt.
4. **2:15 – 3:15 | Live POS Checkout & Invoice PDF**
   - Switch to **Quick POS** -> search or click `Himalayan Organic Tea 250g`, adjust quantity, assign a customer, select `UPI` payment, complete checkout -> immediately open **Invoices** and download the generated PDF invoice.
5. **3:15 – 4:15 | Financial Analytics & FastAPI AI Insights**
   - Open **Business Reports** -> switch to Profit/Sales view to show live margin & expense deduction.
   - Open **AI Insights** -> demonstrate live 7-day / 30-day ML sales forecasts (Ridge/XGBoost vs Moving Average baseline metrics: `MAE`, `RMSE`), days-of-stock reorder warnings, and top/slow-moving product analysis served by the decoupled Python FastAPI service.
