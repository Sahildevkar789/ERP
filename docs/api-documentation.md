# RetailFlow ERP — REST API Documentation

- **Base URL (Backend)**: `/api/v1` (Interactive OpenAPI / Swagger UI available at `/api/v1/docs`)
- **Base URL (AI Microservice)**: `/api/ai` (Internal service-to-service API called by Express)
- **Authentication**: `HttpOnly` JWT cookie (`accessToken`) or `Authorization: Bearer <token>` header.
- **CSRF Protection**: State-changing routes (`POST`, `PATCH`, `DELETE`) protected by `csrfProtection` require the `csrfToken` cookie paired with an `X-CSRF-Token` request header (obtainable via `GET /api/v1/auth/csrf-token`).
- **Response Envelope**:
  - Success: `{ "success": true, "message": "...", "data": ... }` (plus `"meta"` on paginated endpoints)
  - Error: `{ "success": false, "message": "...", "errors": [...] }`

---

## 1. System Health

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` & `/api/v1/health` | Public | Backend liveness, uptime, DB state, replica-set indicator |
| `GET` | `/api/ai/health` (FastAPI) | Public | AI service liveness and configuration check |

---

## 2. Authentication (`/api/v1/auth`)

| Method | Endpoint | Protection | Description |
| --- | --- | --- | --- |
| `GET` | `/auth/csrf-token` | Public | Issues/refreshes double-submit CSRF cookie & returns `{ csrfToken }` |
| `POST` | `/auth/register` | Rate-limited | Creates a new tenant `Company`, default 8 roles, main `Warehouse`, and admin `User` |
| `POST` | `/auth/login` | Rate-limited | Authenticates credentials, sets `accessToken`, `refreshToken`, `csrfToken` cookies |
| `POST` | `/auth/logout` | CSRF | Revokes current refresh token family and clears auth cookies |
| `POST` | `/auth/refresh` | CSRF | Rotates refresh token (`7d`) and re-issues `accessToken` (`15m`) |
| `GET` | `/auth/me` | `authenticate` | Returns authenticated user, role permissions, and company summary |
| `POST` | `/auth/change-password` | `authenticate` + CSRF | Updates password after verifying current password |
| `POST` | `/auth/forgot-password` | Rate-limited | Generates a hashed password reset token |
| `POST` | `/auth/reset-password` | Rate-limited | Resets password using a valid reset token |

---

## 3. Company & Staff RBAC (`/api/v1/companies`)

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/companies/me` | `company:read` | Fetch current company profile, GSTIN, currency, and settings |
| `PATCH` | `/companies/me` | `company:update` + CSRF | Update company profile and operational settings |
| `GET` | `/companies/users` | `users:read` | List company users and available roles |
| `POST` | `/companies/users` | `users:create` + CSRF | Create a staff user assigned to a company role |
| `PATCH` | `/companies/users/:id` | `users:update` + CSRF | Update user role, name, phone, or active status |

---

## 4. Categories & Products (`/api/v1/categories`, `/api/v1/products`)

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/categories` | `categories:read` | Search, filter (`isActive`), and list company categories |
| `POST` | `/categories` | `categories:create` + CSRF | Create category |
| `PATCH` | `/categories/:id` | `categories:update` + CSRF | Update category |
| `DELETE` | `/categories/:id` | `categories:deactivate` + CSRF | Deactivate or delete unused category |
| `GET` | `/products` | `products:read` | Paginated product listing with category, status, brand, search filters |
| `GET` | `/products/search` | `products:read` | Fast lookup by name, SKU, or barcode (used by POS/PO) |
| `POST` | `/products/upload-image` | `products:create` + CSRF | Secure image upload (type & size validated via Multer) |
| `POST` | `/products/import` | `products:create` + CSRF | Bulk CSV product import (`text/csv` / multipart file) |
| `GET` | `/products/export` | `products:export` | Download CSV export of company products |
| `POST` | `/products` | `products:create` + CSRF | Create product (enforces per-company SKU & barcode uniqueness) |
| `GET` | `/products/:id` | `products:read` | Retrieve full product details |
| `PATCH` | `/products/:id` | `products:update` + CSRF | Update product metadata or status |
| `DELETE` | `/products/:id` | `products:deactivate` + CSRF | Deactivate product (prevents hard-delete if transactions exist) |

---

## 5. Warehouses & Inventory (`/api/v1/warehouses`, `/api/v1/inventory`)

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/warehouses` | `warehouses:read` | List warehouses |
| `POST` | `/warehouses` | `warehouses:create` + CSRF | Create warehouse |
| `PATCH` | `/warehouses/:id` | `warehouses:update` + CSRF | Update warehouse metadata/default flag |
| `GET` | `/inventory` | `inventory:read` | Current stock levels filterable by warehouse, product, status |
| `GET` | `/inventory/low-stock` | `inventory:read` | Items at or below `reorderLevel` |
| `GET` | `/inventory/movements` | `stock_movements:read` | Immutable stock movement history ledger |
| `POST` | `/inventory/adjustments` | `inventory:update` + CSRF | Record stock increase/decrease/opening stock with reason |
| `POST` | `/inventory/transfers` | `inventory:update` + CSRF | Atomically transfer stock between two company warehouses |

---

## 6. Suppliers & Procurement (`/api/v1/suppliers`, `/api/v1/purchases`)

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/suppliers` | `suppliers:read` | List/search suppliers |
| `POST` | `/suppliers` | `suppliers:create` + CSRF | Create supplier |
| `PATCH` | `/suppliers/:id` | `suppliers:update` + CSRF | Update supplier |
| `DELETE` | `/suppliers/:id` | `suppliers:deactivate` + CSRF | Deactivate supplier |
| `GET` | `/purchases` | `purchases:read` | List purchase orders by status/supplier/warehouse |
| `POST` | `/purchases` | `purchases:create` + CSRF | Create Draft or Pending Approval PO |
| `GET` | `/purchases/:id` | `purchases:read` | PO detail view with linked Goods Receipts |
| `PATCH` | `/purchases/:id` | `purchases:update` + CSRF | Edit Draft/Pending PO |
| `POST` | `/purchases/:id/approve` | `purchases:approve` + CSRF | Approve PO (no stock increase occurs yet) |
| `POST` | `/purchases/:id/receive` | `goods_receipts:create` + CSRF | Create GRN, increment inventory & `StockMovement` ledger atomically |
| `POST` | `/purchases/:id/cancel` | `purchases:deactivate` + CSRF | Cancel unreceived PO |

---

## 7. Customers, POS & Sales Orders (`/api/v1/customers`, `/api/v1/pos`, `/api/v1/orders`)

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/customers` | `customers:read` | List/search customers |
| `POST` | `/customers` | `customers:create` + CSRF | Create customer |
| `GET` | `/customers/:id` | `customers:read` | Customer profile, credit limit, and order/balance summary |
| `PATCH` | `/customers/:id` | `customers:update` + CSRF | Update customer details |
| `GET` | `/pos/products` | `products:read` | Active products + live available warehouse stock for POS |
| `POST` | `/pos/checkout` | `orders:create` + CSRF | Instant POS sale: creates Order, decrements stock, issues Invoice, optional Payment |
| `GET` | `/orders` | `orders:read` | List sales & POS orders |
| `POST` | `/orders` | `orders:create` + CSRF | Create sales order with atomic stock deduction and invoice generation |
| `GET` | `/orders/:id` | `orders:read` | Full order & line item breakdown |
| `POST` | `/orders/:id/cancel` | `orders:update` + CSRF | Cancel order and restore warehouse inventory |

---

## 8. Payments & Invoices (`/api/v1/payments`, `/api/v1/invoices`)

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/payments` | `payments:read` | Paginated payment & refund ledger |
| `POST` | `/payments` | `payments:create` + CSRF | Record inbound payment (`cash`, `upi`, `card`, `bank_transfer`) or outbound refund |
| `GET` | `/payments/:id` | `payments:read` | Single payment transaction detail |
| `POST` | `/payments/webhook` | HMAC Signature (`x-payment-signature`) | Verifies gateway webhook HMAC-SHA256 before settling pending payments |
| `GET` | `/invoices` | `invoices:read` | List company invoices with payment status filter |
| `GET` | `/invoices/:id` | `invoices:read` | Full invoice detail view |
| `POST` | `/invoices/:id/generate-pdf` | `invoices:read` + CSRF | Streams generated A4 GST/retail PDF invoice (`application/pdf`) |

---

## 9. Expenses, Notifications, Dashboard & Reports

| Method | Endpoint | Protection / Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/expenses` | `expenses:read` | Filter expenses by category, status, date range |
| `GET` | `/expenses/export` | `expenses:export` | Export filtered expenses as CSV |
| `POST` | `/expenses/upload-attachment` | `expenses:create` + CSRF | Upload receipt attachment securely |
| `POST` | `/expenses` | `expenses:create` + CSRF | Create expense entry |
| `PATCH` | `/expenses/:id` | `expenses:update` + CSRF | Update or approve/reject expense |
| `GET` | `/notifications` | `notifications:read` | List unread/all notifications (`low_stock`, alerts) |
| `PATCH` | `/notifications/:id/read` | `notifications:read` + CSRF | Mark single notification read |
| `PATCH` | `/notifications/read-all` | `notifications:read` + CSRF | Mark all company notifications read |
| `GET` | `/dashboard/overview` | `authenticate` | Combined summary KPIs, 7/30d sales trend, top products, low stock, recent orders |
| `GET` | `/dashboard/{summary,sales-chart,top-products,low-stock,recent-orders}` | `authenticate` | Individual dashboard widgets |
| `GET` | `/reports/{sales,inventory,purchases,expenses,profit}` | `reports:read` | Operational & financial analytics (`from`, `to` ISO dates, profit margin calculation) |

---

## 10. AI Forecasting & Insights (`/api/v1/ai` -> FastAPI `/api/ai`)

| Express Endpoint | FastAPI Endpoint | Description |
| --- | --- | --- |
| `GET /api/v1/ai/forecast/sales?horizon=7\|30` | `POST /api/ai/forecast/sales` | Compares Ridge, XGBoost, and Moving Average baseline chronologically (`MAE`, `RMSE`, `MAPE`) |
| `GET /api/v1/ai/forecast/inventory` | `POST /api/ai/forecast/inventory` | Estimates days of stock remaining, stockout risk, suggested reorder qty & date |
| `GET /api/v1/ai/insights` | `POST /api/ai/insights/top-products` | Identifies best-sellers, slow movers, increasing/declining demand trends, and reorder warnings |

---

## 11. RetailFlow Growth Intelligence (`/api/v1/growth`)

All routes require `growth_intelligence` RBAC permissions (`read`, `create`, `update`, `export`) and exclude cancelled, refunded, and test orders (`isTest: true`) from valid sales revenue and ROAS.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/growth/overview` | Executive Growth KPIs, category/warehouse sales, marketing ROAS, top recommendations, upcoming events |
| `GET` | `/growth/sales-trends` | Filterable (`today`, `7d`, `30d`, `90d`, `12m`, `custom`, `categoryId`, `productId`) sales trends + returning/new buyers |
| `GET` | `/growth/sales-trends/export` | Export filtered daily sales trends as CSV |
| `GET` | `/growth/seasonal-analysis` | Company-learned seasonal breakdown (Summer/Monsoon/Winter), festival metrics, recurring/seasonal SKUs |
| `GET` | `/growth/events` | List company festival & seasonal calendar events (auto-seeded editable defaults) |
| `POST` | `/growth/events` | Create custom regional festival / promotion calendar window |
| `PATCH` | `/growth/events/:id` | Update festival/season dates, lift estimate, or status |
| `GET` | `/growth/forecast/sales?horizon=7\|30\|90` | 7/30/90-day FastAPI chronological ML forecast (`MAE`, `RMSE`, `WAPE`, `MAPE`, prediction intervals) & logs `ForecastRun` |
| `GET` | `/growth/forecast/products` | Product & category demand (`7d`/`30d`/`90d`), stockout dates, seasonal lift, human-approved reorder quantities |
| `GET` | `/growth/campaigns` | List campaigns with combined manual + live UTM-attributed KPIs (`CTR`, `Conversion Rate`, `CPC`, `CPA`, `ROAS`) |
| `GET` | `/growth/campaigns/export` | Export campaign metrics & ROAS report as CSV |
| `POST` | `/growth/campaigns` | Create campaign with unique company `utmCampaign` identifier |
| `PATCH` | `/growth/campaigns/:id` | Update campaign schedule, budget, channel, UTM slug, or status |
| `GET` | `/growth/campaigns/:id/performance` | Detailed campaign performance breakdown, manual snapshots, attributed UTM orders & assumptions |
| `POST` | `/growth/campaigns/:id/performance` | Record manual campaign snapshot (`impressions`, `clicks`, `visitors`, `leads`, `orders`, `revenue`, `spend`) |
| `GET` | `/growth/recommendations` | Evidence-backed AI business recommendations with period, reason, limitations & target action link |
| `GET` | `/growth/integrations` | Honest readiness check for GA4, Google Ads, Meta Ads & Email Marketing connectors |

---

## 12. Razorpay Demo Checkout (`/api/v1/razorpay`)

| Method | Endpoint | Protection / Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/razorpay/demo-catalog` | Public (demo-only) | Returns controlled `[DEMO] RetailFlow Flagship Store` catalog products |
| `POST` | `/razorpay/create-order` | `authenticate` + CSRF + `orders:create`, `payments:create` | Creates unpaid ERP Order/Invoice + Razorpay order in `RAZORPAY_MODE` (`test`) without deducting stock yet |
| `POST` | `/razorpay/verify-payment` | `authenticate` + CSRF + `payments:create` | Verifies HMAC-SHA256 `razorpay_signature` + amount equality, marks payment `completed`, deducts inventory once, settles invoice |
| `POST` | `/razorpay/payment-failed` | `authenticate` + CSRF + `payments:create` | Records failed gateway attempt without touching inventory or settling order |
| `POST` | `/razorpay/webhook` | Raw-body HMAC (`x-razorpay-signature`) | Handles `payment.captured`, `order.paid`, and `payment.failed` idempotently using `x-razorpay-event-id` + atomic claim |
| `GET` | `/razorpay/payments` | `authenticate` + `payments:read` | Lists Razorpay gateway transactions & environment badges (`test`/`live`) for the Admin dashboard |

---

## 13. AI Business Assistant & RAG Knowledge Base (`/api/v1/assistant`)

All routes require `authenticate` and `assistant` RBAC permissions (`read`, `create`, `update`, `deactivate`). Uploaded files (`.pdf`, `.docx`, `.txt`, `.csv`, max `5 MB`) pass magic-byte signature validation before SentenceTransformer + ChromaDB indexing.

| Method | Endpoint | Protection / Permission | Description |
| --- | --- | --- | --- |
| `POST` | `/assistant/chat` | `assistant:create` + CSRF + chat rate limiter | Runs whitelisted RBAC-gated ERP tools + company-scoped ChromaDB RAG query + FastAPI grounded reply |
| `GET` | `/assistant/conversations` | `assistant:read` | Lists paginated assistant conversations owned by the authenticated user & company |
| `GET` | `/assistant/conversations/:id` | `assistant:read` | Retrieves full message history, sources, reporting periods, and model provider metadata |
| `DELETE` | `/assistant/conversations/:id` | `assistant:read` + CSRF | Deletes a user's conversation inside their company |
| `POST` | `/assistant/documents/upload` | `assistant:update` + CSRF | Uploads `.pdf`/`.docx`/`.txt`/`.csv`, validates signature, extracts text, chunks, and indexes in ChromaDB |
| `GET` | `/assistant/documents` | `assistant:read` | Lists company-scoped uploaded knowledge base documents and indexing statuses |
| `POST` | `/assistant/documents/:id/reindex` | `assistant:update` + CSRF | Re-extracts, re-chunks, and replaces ChromaDB vectors for a company document |
| `DELETE` | `/assistant/documents/:id` | `assistant:deactivate` + CSRF | Deletes uploaded document file, MongoDB metadata, and tenant-scoped ChromaDB vectors |

### Internal FastAPI RAG & Assistant Endpoints (`/api/ai`)
- `POST /api/ai/rag/ingest` — Extracts `.pdf`/`.docx`/`.txt`/`.csv`, chunks text, generates `all-MiniLM-L6-v2` embeddings, and upserts `company_id`-tagged chunks into ChromaDB.
- `DELETE /api/ai/rag/documents/{company_id}/{document_id}` — Deletes vectors matching `company_id` + `document_id`.
- `POST /api/ai/rag/query` — Queries ChromaDB strictly filtered by `company_id` plus built-in RetailFlow ERP FAQs.
- `POST /api/ai/assistant/chat` — Synthesizes grounded Markdown answers with citations and prompt-injection filtering.
