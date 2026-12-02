# RetailFlow ERP

A multi-tenant, production-ready **Retail Management & Inventory ERP** built with **React + Vite**, **Node.js + Express + MongoDB**, and a decoupled **Python FastAPI AI/ML Analytics Service**. Designed with integer-paise monetary precision, RBAC security, atomic inventory ledgers, POS billing, procurement workflows, GST-ready PDF invoicing, and time-series demand forecasting.

---

## 1. Project Overview

RetailFlow ERP enables retail stores, supermarkets, electronics shops, wholesalers, and pharmacy businesses to run end-to-end operations from a single tenant-isolated platform:
- Multi-company SaaS isolation (`companyId` enforced strictly from authenticated sessions)
- Complete product & warehouse inventory control with immutable stock movement audits
- Purchase order approvals -> Goods Receipt Note (GRN) receiving -> supplier tracking
- High-speed Point of Sale (POS) checkout, sales orders, partial/split payments, and server-rendered PDF invoices
- Expense management, P&L business reporting, and Python ML forecasting for sales & stockouts

---

## 2. Features

- **Authentication & RBAC Security**: `HttpOnly` access JWTs (`15m`), rotating SHA-256 refresh tokens (`7d`) with reuse detection, double-submit CSRF tokens, `bcrypt` password hashing, and 8 default company roles with `resource:action` permission granularity.
- **Product & Category Management**: Hierarchical categories, per-company unique SKUs/barcodes, secure image uploads, CSV bulk import/export, integer paise cost/selling pricing, tax rates in basis points, and transaction-safe deactivation.
- **Multi-Warehouse Inventory**: Warehouse stock balances, low-stock threshold alerts, manual stock adjustments, inter-warehouse transfers, and immutable `StockMovement` ledger entries (`balanceBefore` -> `balanceAfter`).
- **Suppliers & Procurement**: Supplier directory, PO lifecycle (`Draft`, `Pending Approval`, `Approved`, `Partially Received`, `Received`, `Cancelled`), approval separation (no stock added until GRN), and atomic GRN stock receipting.
- **Customers, POS & Sales Orders**: Customer balances/credit limits, fast POS product/barcode search, atomic checkout deductions, order cancellation restock, and automatic invoice generation.
- **Payments & Invoicing**: Cash, UPI, Card, and Bank Transfer payments, partial/multi-payment tracking, authorized refunds, HMAC-SHA256 gateway webhook verification, and downloadable A4 PDF invoices (`pdfkit`).
- **Expenses & Business Reports**: Categorized expense tracking with receipts/CSV export, date-filtered Sales, Inventory, Purchases, Expenses, and Net Profit reports.
- **AI/ML Forecasting Microservice**: Chronological time-series comparison (Ridge Regression & XGBoost vs 7-day Moving Average baseline with `MAE`, `RMSE`, `WAPE`, `MAPE`), days-of-stock-remaining estimation, suggested reorder dates/quantities, and product velocity trends.
- **RetailFlow AI Business Assistant (`/assistant` + Floating Chat Widget)**: Tenant-isolated business Q&A and document RAG chatbot powered by **Sentence Transformers** (`all-MiniLM-L6-v2`) + **ChromaDB** for `.pdf`, `.docx`, `.txt`, and `.csv` knowledge-base ingestion, paired with whitelisted RBAC-gated ERP aggregation tools (sales, inventory, low stock, orders, purchases, suppliers, customers, expenses, profit) and configurable LLM provider support (`grounded_local`, `openai`, `gemini`).
- **RetailFlow Growth Intelligence (`/growth/*`)**: Sales & customer retention analytics across `today`/`7d`/`30d`/`90d`/`12m`/custom filters, editable seasonal/festival calendar (`Diwali`, `Holi`, `Eid`, `Christmas`, `New Year`, `Summer`/`Monsoon`/`Winter`), `7/30/90`-day FastAPI seasonal & product demand forecasts, marketing campaign management with manual performance tracking + UTM sales attribution (`CTR`, `Conversion`, `CPC`, `CPA`, `ROAS`), evidence-backed AI recommendations, CSV exports, and future-ready GA4/Google Ads/Meta Ads integration status.

---

## 3. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend (`client/`)** | React `18.3.1`, Vite `6.0.6`, Tailwind CSS `3.4.17`, React Router `7.1.1`, TanStack Query `5.62.7`, Axios `1.7.9`, React Hook Form `7.54.2`, Zod `3.24.1`, Recharts `2.15.0`, Lucide React `0.468.0`, Vitest `2.1.8` |
| **Backend (`server/`)** | Node.js, Express `4.21.2`, Mongoose `8.9.3` (MongoDB), Zod `3.24.1`, JWT (`jsonwebtoken`), `bcrypt`, Helmet, CORS, Rate Limiter, Multer `2.5.0`, PDFKit `0.15.0`, Swagger (`swagger-jsdoc` / `swagger-ui-express`), Jest `29.7.0` + Supertest |
| **AI Service (`ai-service/`)** | Python `3.12`, FastAPI `0.115.6`, Uvicorn `0.34.0`, Pandas `2.2.3`, NumPy `2.2.1`, Scikit-learn `1.6.0`, XGBoost `2.1.3`, Joblib `1.4.2`, Sentence Transformers `6.3.0`, ChromaDB `1.5.9`, PyPDF `7.2.0`, `python-docx` `1.2.0`, Pytest `8.3.4` |

---

## 4. Screenshots

Live portfolio screenshots captured from `[DEMO] RetailFlow Flagship Store` (`docs/screenshots/`):

| Screen | Screenshot |
| --- | --- |
| **Sign In** | ![Login](docs/screenshots/01-login.png) |
| **Executive Dashboard** | ![Dashboard](docs/screenshots/02-dashboard.png) |
| **Product Catalog** | ![Products](docs/screenshots/03-products.png) |
| **Multi-Warehouse Inventory** | ![Inventory](docs/screenshots/04-inventory.png) |
| **Suppliers Directory** | ![Suppliers](docs/screenshots/05-suppliers.png) |
| **Purchase Orders & GRN** | ![Purchases](docs/screenshots/06-purchase-orders.png) |
| **Quick POS Terminal** | ![POS](docs/screenshots/07-pos.png) |
| **Invoices & PDF Billing** | ![Invoices](docs/screenshots/08-invoices.png) |
| **Business Reports** | ![Reports](docs/screenshots/09-reports.png) |
| **AI Demand & Sales Forecast** | ![AI Insights](docs/screenshots/10-ai-insights.png) |

---

## 5. Architecture

```mermaid
flowchart LR
    User["Browser (Store Admin / Cashier)"] -->|"SPA / HTTPS"| Client["React + Vite Client (client/)"]
    Client -->|"/api/v1/* (HttpOnly JWT + X-CSRF-Token)"| Server["Express Modular Monolith (server/)"]
    Server -->|"Mongoose ODM (companyId tenant scope)"| Mongo[("MongoDB / Atlas")]
    Server -->|"POST /api/ai/* (X-AI-Service-Secret)"| AI["FastAPI ML Service (ai-service/)"]
    AI -->|"Scikit-Learn & XGBoost"| Forecast["Sales & Inventory Forecasts"]
```

Detailed diagrams and database schema documentation:
- [`docs/architecture.md`](docs/architecture.md)
- [`docs/database-schema.md`](docs/database-schema.md) (includes full Mermaid ER diagram)
- [`docs/ai-model-evaluation.md`](docs/ai-model-evaluation.md)

---

## 6. Installation

### Prerequisites
- **Node.js** `>= 20.x` and `npm`
- **MongoDB** `>= 6.x` running locally or a **MongoDB Atlas** cluster
- **Python** `3.12+` with `venv` support

### Clone & Install Dependencies

```bash
# 1. Backend
cd server
npm install

# 2. Frontend
cd ../client
npm install

# 3. Python AI Microservice
cd ../ai-service
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

---

## 7. Environment Variables

Copy each `.env.example` to `.env` inside its respective directory (`server/.env`, `client/.env`, `ai-service/.env`):

### `server/.env` ([`server/.env.example`](server/.env.example))
| Variable | Default / Example | Purpose |
| --- | --- | --- |
| `PORT` | `5000` | Express HTTP port |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/retailflow_erp` | MongoDB connection string (Atlas replica set for production ACID) |
| `REQUIRE_TRANSACTIONS` | `false` (`true` in production) | Rejects standalone MongoDB if multi-document ACID sessions are required |
| `COOKIE_SAME_SITE` | `lax` (`none` for cross-site prod) | SameSite cookie attribute (`lax`, `strict`, `none`) |
| `JWT_ACCESS_SECRET` | *(min 16 chars, distinct)* | Signs access JWT (`15m`) |
| `JWT_REFRESH_SECRET` | *(min 16 chars, distinct)* | Signs refresh JWT (`7d`) |
| `CLIENT_URL` | `http://localhost:5173` | Allowed CORS frontend origin(s) |
| `AI_SERVICE_URL` | `http://localhost:8000` | FastAPI base URL |
| `AI_SERVICE_SECRET` | *(shared secret)* | Authenticates Express -> FastAPI requests |
| `PAYMENT_WEBHOOK_SECRET` | *(min 12 chars)* | HMAC-SHA256 secret for payment webhooks |
| `EMAIL_TRANSPORT` | `memory` (`smtp` in production) | Password reset email delivery (`smtp` or dev-safe `memory`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | *(when `smtp`)* | SMTP relay connection settings |
| `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | *(when `smtp`)* | SMTP authentication credentials & sender address |

### `client/.env` ([`client/.env.example`](client/.env.example))
| Variable | Default / Example | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | `http://localhost:5000/api/v1` | Backend REST API base URL |

### `ai-service/.env` ([`ai-service/.env.example`](ai-service/.env.example))
| Variable | Default / Example | Purpose |
| --- | --- | --- |
| `AI_SERVICE_SECRET` | *(must match server `AI_SERVICE_SECRET`)* | Constant-time header auth secret (`X-AI-Service-Secret`) |
| `MODEL_PATH` | `./app/models/saved` | Joblib / saved model directory |
| `CHROMA_PATH` | `./chroma_data` | Persistent ChromaDB vector store path |
| `EMBEDDING_MODEL` | `all-MiniLM-L6-v2` | Sentence Transformers model used for document & FAQ embeddings |
| `LLM_PROVIDER` | `grounded_local` | Assistant synthesis mode (`grounded_local`, `openai`, or `gemini`) |
| `LLM_API_KEY`, `LLM_MODEL` | *(empty by default)* | Optional external LLM API key & model override (never exposed to browser) |

---

## 8. Local Development Commands

Run all three services in separate terminals:

```bash
# Terminal 1 — Backend API (http://localhost:5000)
cd server
npm run db:indexes
npm run seed:demo   # Optional: provisions isolated demo store
npm run dev

# Terminal 2 — Python AI Service (http://localhost:8000)
cd ai-service
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000

# Terminal 3 — React Frontend (http://localhost:5173)
cd client
npm run dev
```

### Controlled Demo Credentials
- **Company**: `[DEMO] RetailFlow Flagship Store` (`demo-retailflow-store`)
- **Admin**: `admin@demo.retailflow.local` / `Demo@12345`
- **Manager**: `manager@demo.retailflow.local` / `Demo@12345`
- **Cashier**: `cashier@demo.retailflow.local` / `Demo@12345`
- Full walkthrough script: [`docs/user-guide.md`](docs/user-guide.md)

---

## 9. Testing Commands

```bash
# Backend integration & unit suite (Jest + Supertest)
cd server
npm test

# Frontend unit tests & production build check (Vitest + Vite)
cd client
npm test
npm run build

# Python AI model & endpoint tests (Pytest)
cd ai-service
.\.venv\Scripts\pytest.exe -v
```

Latest verified test output summary: [`docs/testing-report.md`](docs/testing-report.md).

---

## 10. API Documentation

- **Markdown Reference**: [`docs/api-documentation.md`](docs/api-documentation.md)
- **Live Interactive Swagger UI**: Start the backend and visit `http://localhost:5000/api/v1/docs`

---

## 11. Deployment Instructions

Production configurations included in this repository:
- Frontend Vercel SPA rewrites: [`client/vercel.json`](client/vercel.json)
- Backend + AI Render blueprint: [`render.yaml`](render.yaml)
- AI Service Docker image: [`ai-service/Dockerfile`](ai-service/Dockerfile)

Follow step-by-step cloud setup (Vercel + Render/Railway + MongoDB Atlas replica-set backups & indexes) in [`docs/deployment-guide.md`](docs/deployment-guide.md).

---

## 12. Future Enhancements

- Multi-tier SaaS subscription billing, plan quotas, and platform Super Admin console
- Serial/batch expiry tracking (FEFO), barcode label printing, and POS hardware scanner profiles
- Automated SMTP / WhatsApp Business alerts for low stock, PO approvals, and payment reminders
- Multi-currency FX ledger support and automated GST GSTR-1 / GSTR-3B export sheets
