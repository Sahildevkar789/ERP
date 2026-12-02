# RetailFlow ERP — System Architecture

## 1. High-Level Topology

RetailFlow ERP uses a three-service architecture separated by clear HTTP boundaries:

```mermaid
flowchart LR
    User["Store Staff / Admin Browser"] -->|"HTTPS / SPA"| Client["React + Vite Client (client/)"]
    Client -->|"/api/v1/* (Cookie JWT + X-CSRF-Token)"| Server["Express Modular Monolith (server/)"]
    Server -->|"Mongoose ODM (Tenant companyId)"| DB[("MongoDB / Atlas Replica Set")]
    Server -->|"POST /api/ai/* (X-AI-Service-Secret)"| AI["FastAPI ML Service (ai-service/)"]
    AI -->|"Joblib / In-Memory Models"| Models["Sales & Inventory Forecasters"]
    AI -->|"Sentence Transformers + ChromaDB"| Chroma[("Tenant-Isolated RAG Vectors")]
```

## 2. Service Responsibilities

1. **Frontend SPA (`client/`)**
   - Built with React `18.3.1`, Vite `6.0.6`, Tailwind CSS `3.4.17`, React Router `7.1.1`, TanStack Query `5.62.7`, React Hook Form `7.54.2`, Zod `3.24.1`, Axios `1.7.9`, Recharts `2.15.0`, and Lucide React `0.468.0`.
   - Configured for Vercel SPA routing via [`client/vercel.json`](../client/vercel.json).
   - Uses `withCredentials: true` and an Axios response interceptor that automatically fetches CSRF tokens (`GET /api/v1/auth/csrf-token`) and retries expired sessions once via `POST /api/v1/auth/refresh`.

2. **Core Backend Modular Monolith (`server/`)**
   - Built on Node.js, Express `4.21.2`, Mongoose `8.9.3`, Zod `3.24.1`, PDFKit `0.15.0`, and Multer `2.5.0`.
   - Exposes REST endpoints under `/api/v1/*`, Swagger OpenAPI UI under `/api/v1/docs`, health checks (`/health`, `/api/v1/health`), and static uploaded assets under `/uploads`.
   - Deployed behind reverse proxies with `app.set('trust proxy', 1)` configured in [`server/src/app.js`](../server/src/app.js).
   - Feature modules (`server/src/modules/`):
     - `auth` — Company registration, login, rotating refresh tokens, CSRF issuance, password change/reset.
     - `companies` — Company settings (`GET/PATCH /companies/me`), staff/role administration (`/companies/users`).
     - `categories`, `products` — Product catalog, image upload (`/uploads`), CSV import/export, barcode/SKU lookup.
     - `warehouses`, `inventory` — Multi-warehouse balances, manual adjustments, atomic inter-warehouse transfers, immutable `StockMovement` ledger.
     - `suppliers`, `purchases` — Supplier catalog, PO approval workflow, Goods Receipt Notes (GRN), stock increment on receipt.
     - `customers`, `orders`, `pos` — Customer credit tracking, POS barcode checkout, sales order lifecycle & cancellation restock.
     - `payments`, `invoices` — Partial/multi-method payments, HMAC-SHA256 webhook verification, server-generated PDF invoices via `pdfkit`.
     - `expenses`, `reports`, `dashboard`, `notifications` — Expense approvals/CSV export, profit & operational reports, low-stock/dashboard KPIs.
     - `ai` — Aggregates tenant historical sales/inventory/products and forwards requests securely to FastAPI, falling back deterministically if `ai-service` is offline or unconfigured.
     - `assistant` — RetailFlow AI Business Assistant & RAG Knowledge Base (`/api/v1/assistant`): executes whitelisted RBAC-gated ERP aggregation tools (never arbitrary LLM DB queries), manages conversation history & file signature checks, and coordinates with FastAPI for document chunking, vector retrieval, and prompt-injection-guarded synthesis.
     - `growth` — RetailFlow Growth Intelligence module: sales/customer retention analytics, seasonal festival calendar, FastAPI 7/30/90-day seasonal & product demand forecasts, marketing campaigns & UTM order attribution (`CTR`, `Conversion Rate`, `CPC`, `CPA`, `ROAS`), evidence-backed AI recommendations, and future-ready external integration status (`GA4`, `Google Ads`, `Meta Ads`, `Email`).

3. **AI / Analytics Service (`ai-service/`)**
   - Built with Python `3.12`, FastAPI `0.115.6`, Pandas `2.2.3`, NumPy `2.2.1`, Scikit-learn `1.6.0`, XGBoost `2.1.3`, Joblib `1.4.2`, Sentence Transformers `6.3.0`, ChromaDB `1.5.9`, `pypdf` `7.2.0`, and `python-docx` `1.2.0`.
   - Completely decoupled from MongoDB: accepts structured, tenant-scoped JSON aggregated by Express and verifies `X-AI-Service-Secret` with constant-time comparison (`hmac.compare_digest`).
   - Enforces startup `lifespan` checks ensuring `MODEL_PATH` and `CHROMA_PATH` directories exist and `AI_SERVICE_SECRET` is configured (`>= 12` chars).
   - Stores RAG document embeddings in persistent ChromaDB strictly partitioned by `company_id` metadata filters, strips instruction-like prompt injections from `<untrusted_document>` excerpts, and supports configurable `LLM_PROVIDER` (`grounded_local`, `openai`, `gemini`).

## 3. Request Lifecycle & Security Controls

```mermaid
sequenceDiagram
    participant C as Browser Client
    participant E as Express API
    participant M as MongoDB
    participant A as FastAPI AI

    C->>E: POST /api/v1/auth/login
    E->>M: Verify user & bcrypt hash
    M-->>E: User + Role permissions
    E-->>C: Set HttpOnly accessToken, refreshToken, csrfToken cookies
    C->>E: POST /api/v1/orders (cookies + X-CSRF-Token)
    E->>E: authenticate -> csrfProtection -> authorize('orders','create') -> validate(Zod)
    E->>M: Atomic transaction / conditional guard ($gte qty) + StockMovement + Invoice + AuditLog
    M-->>E: Committed Order + Invoice
    E-->>C: 201 Created
    C->>E: GET /api/v1/ai/forecast/sales
    E->>M: Aggregate companyId sales & stock
    E->>A: POST /api/ai/forecast/sales (X-AI-Service-Secret)
    A-->>E: ML forecast + MAE/RMSE metrics
    E-->>C: 200 OK
```

- **Multi-Tenancy**: `req.user.companyId` is injected exclusively from the verified JWT / user document; `companyId` in request bodies/queries is never trusted.
- **NoSQL Injection Prevention**: Custom recursive `sanitizeInput` strips `$`-prefixed operators and dotted keys from `req.body`, `req.query`, and `req.params`.
- **Transactional Integrity**: `runInTransaction` in [`server/src/utils/transaction.js`](../server/src/utils/transaction.js) uses MongoDB replica-set ACID sessions on Atlas/replica sets, and gracefully executes single-node conditional atomic updates during standalone local development.
- **Monetary Precision**: Every monetary quantity is stored and transmitted as integer **paise** (`100` paise = `1 INR`) to prevent IEEE-754 floating-point drift.
