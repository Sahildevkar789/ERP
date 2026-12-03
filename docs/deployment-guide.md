# RetailFlow ERP — Production Deployment Guide

RetailFlow ERP consists of three independently deployable services backed by MongoDB Atlas.

---

## 1. MongoDB Atlas Setup

1. Create a **MongoDB Atlas M10+ or M0/Flex Replica Set** cluster (`mongodb+srv://...`).
   > **Note**: Multi-document ACID transactions (`session.withTransaction`) in [`server/src/utils/transaction.js`](../server/src/utils/transaction.js) activate automatically whenever MongoDB reports a replica set (`setName`). On standalone local MongoDB, `runInTransaction` falls back safely to conditional atomic queries (`$gte` stock guards).
2. Create a dedicated database user with `readWrite` permissions scoped only to the production database (never embed credentials in git or client bundles).
3. Configure **Network Access** allow-listing your Render/Railway backend outbound IPs (or private VPC peering).
4. Enable **Automated Cloud Backups / Continuous Snapshots** in Atlas.
5. Run index synchronization once against your Atlas URI before opening traffic:
   ```bash
   cd server
   MONGODB_URI="mongodb+srv://..." npm run db:indexes
   ```

---

## 2. Backend Deployment (Render / Railway)

A Render blueprint is pre-configured at [`render.yaml`](../render.yaml) (`retailflow-erp-backend`).

- **Root Directory**: `server`
- **Build Command**: `npm install`
- **Start Command**: `npm start` (`node src/server.js`)
- **Health Check Path**: `/api/v1/health`

### Required Backend Environment Variables

| Variable | Description | Example / Requirement |
| --- | --- | --- |
| `NODE_ENV` | Runtime mode (`production` enables `Secure` cookies, strips internal error details, rejects `dev_` secrets) | `production` |
| `PORT` | HTTP port bound by Express | `5000` (or platform `$PORT`) |
| `MONGODB_URI` | MongoDB Atlas replica-set connection string | `mongodb+srv://...` |
| `REQUIRE_TRANSACTIONS` | Reject startup / transactional calls if DB is standalone (set `true` in production!) | `true` |
| `COOKIE_SAME_SITE` | `none` when client & API are on separate domains (e.g., Vercel + Render), or `lax` / `strict` on shared parent domain | `none` |
| `JWT_ACCESS_SECRET` | Secret for short-lived access tokens (`15m`), must differ from refresh secret | 32+ random characters |
| `JWT_REFRESH_SECRET` | Secret for rotating refresh tokens (`7d`), must differ from access secret | 32+ distinct random characters |
| `CLIENT_URL` | Deployed frontend origin(s) for CORS (`withCredentials: true`) | `https://retailflow-erp.vercel.app` |
| `AI_SERVICE_URL` | Private/HTTPS URL of deployed FastAPI service | `https://retailflow-ai-service.onrender.com` |
| `AI_SERVICE_SECRET` | Shared internal secret matching `ai-service` (`>= 12` chars) | Random 32+ char token |
| `PAYMENT_WEBHOOK_SECRET` | HMAC-SHA256 signing secret for external payment webhooks | Random 32+ char token |
| `EMAIL_TRANSPORT` | `smtp` for live password reset emails (`memory` allowed only in local dev/test) | `smtp` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Outbound SMTP relay host/port/TLS settings | `smtp.resend.com` / `587` / `false` |
| `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | SMTP authentication credentials & verified sender address | `no-reply@yourdomain.com` |
| `RAZORPAY_KEY_ID` | Razorpay Key ID (`rzp_test_...` strictly required when `RAZORPAY_MODE=test`) | `rzp_test_...` |
| `RAZORPAY_KEY_SECRET` | Server-only Razorpay Key Secret (never exposed to browser) | Secret string |
| `RAZORPAY_WEBHOOK_SECRET` | Secret configured in Razorpay Dashboard for raw-body `x-razorpay-signature` webhooks | Secret string |
| `RAZORPAY_MODE` | Checkout mode (`test` refuses `rzp_live_*` keys) | `test` |
| `BCRYPT_SALT_ROUNDS` | Optional bcrypt cost factor (default `10`) | `10` |

### Reverse Proxy, Replica Set & Cookie Checklist

- **Replica Set Verification**: Check `GET /api/v1/health` -> verify `databaseTopology: "replica_set"` and `transactionsSupported: true`. Standalone instances explicitly log a warning and return `transactionsSupported: false` (blocked at startup if `REQUIRE_TRANSACTIONS=true`).
- [`server/src/app.js`](../server/src/app.js) sets `app.set('trust proxy', 1)` so rate limiters and `req.secure` evaluate properly behind Render/Railway load balancers.
- Ensure `CLIENT_URL` matches the exact Vercel origin(s) (trailing slashes normalized automatically) and configure `COOKIE_SAME_SITE=none` when Vercel and Render do not share a parent domain (or map `api.yourdomain.com` + `app.yourdomain.com` with `COOKIE_SAME_SITE=lax`).

---

## 3. AI Service Deployment (Render Python / Docker)

Configured in [`render.yaml`](../render.yaml) (`retailflow-ai-service`) and containerized via [`ai-service/Dockerfile`](../ai-service/Dockerfile).

- **Root Directory**: `ai-service`
- **Docker Build**:
  ```bash
  docker build -t retailflow-ai-service ./ai-service
  docker run -p 8000:8000 -e AI_SERVICE_SECRET="your_shared_secret" retailflow-ai-service
  ```
- **Render Native Python**:
  - **Build Command**: `pip install -r requirements.txt`
  - **Start Command**: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
  - **Health Check Path**: `/api/ai/health`
- **Startup Checks (`lifespan`)**: Verifies/creates `MODEL_PATH` directory and checks that `AI_SERVICE_SECRET` meets minimum length requirements (`>= 12` chars).
- **Resiliency**: If `AI_SERVICE_URL` is unreachable or cold-starting, Express [`ai.service.js`](../server/src/modules/ai/ai.service.js) seamlessly serves deterministic statistical fallbacks (`fallbackUsed: true`) without crashing the UI.

---

## 4. Frontend Deployment (Vercel)

Configured with SPA rewrite rules in [`client/vercel.json`](../client/vercel.json) so direct browser refreshes on `/products`, `/pos`, or `/ai-insights` serve `/index.html`.

- **Root Directory**: `client`
- **Framework Preset**: Vite
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variable**:
  - `VITE_API_URL` = `https://<your-backend-host>/api/v1`

---

## 5. Controlled Demo Seeding (Portfolio Environments Only)

Never run demo seeding against a customer database with unverified backups. The demo script targets only the isolated company slug `demo-retailflow-store` (`[DEMO] RetailFlow Flagship Store`):

```bash
cd server
DEMO_USER_PASSWORD="ChooseAStrongDemoPassword" npm run seed:demo
```

---

## 6. Recommended Free-Tier Deployment Stack (Zero Credit Card Required)

| Service | Free Platform | Key Config |
| --- | --- | --- |
| **Database** | **MongoDB Atlas M0 Free** (`512 MB`) | Supports replica-set ACID transactions; add `0.0.0.0/0` in Network Access if your host has dynamic outbound IPs |
| **Frontend (`client/`)** | **Vercel Hobby (Free)** | Root: `client`, Build: `npm run build`, Output: `dist`, Env: `VITE_API_URL=https://<backend>.onrender.com/api/v1` |
| **Backend (`server/`)** | **Render Free Web Service** (`512 MB`) | Root: `server`, Build: `npm install`, Start: `npm start`, Health: `/api/v1/health`, Env: `NODE_ENV=production`, `COOKIE_SAME_SITE=none`, `REQUIRE_TRANSACTIONS=true`, `EMAIL_TRANSPORT=memory` (unless SMTP is configured) |
| **AI Service (`ai-service/`)** | **Hugging Face Spaces Free Docker** (`16 GB RAM`) | Copy [`ai-service/Dockerfile`](../ai-service/Dockerfile), `requirements.txt`, and `app/` into a Docker Space (`app_port: 7860`, set `PORT=7860` and `AI_SERVICE_SECRET` in Space Secrets). **Why HF Spaces instead of Render Free?** Sentence Transformers + PyTorch + ChromaDB exceed Render Free's `512 MB` RAM limit |
