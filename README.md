# HexHive Website & Admin Platform

Official website and admin workspace for **HexHive Solutions** — featuring a React + Vite frontend and a FastAPI backend for admin authentication, **Lab Inventory & Lending**, **Invoice Persistence**, and **auth-gated Certificate & Invoice generators** (with Base62 + AES-CTR certificate code generation and verification).

---

## Project Structure

```text
Hexhive Website/
├── backend/
│   ├── main.py                  # FastAPI app (auth, inventory, loans, invoices, protected JS)
│   ├── database.py              # SQLite schema (WAL mode, foreign keys, auto-migrations)
│   ├── config.py                # Env loader (.env), paths, CORS, JWT & Supabase config
│   ├── security.py              # Salted scrypt password hashing & JWT tokens
│   ├── supabase_client.py       # Lightweight httpx client for Supabase Storage & PostgREST
│   ├── supabase_schema.sql      # One-time Postgres schema for Supabase SQL Editor
│   ├── protected_modules/       # Auth-gated ES module bundles (certificate.js, invoice.js)
│   ├── tests/                   # 28 isolated pytest checks
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── context/             # ThemeProvider, AuthProvider, InventoryProvider
│   │   ├── services/api.js      # Fetch client with Bearer token handling
│   │   ├── components/          # Navbar, PrivateRoute, ProtectedModuleLoader, ThemeToggle
│   │   ├── pages/               # Public pages + Inventory, Login, Certificate, Invoice
│   │   └── utils/certCrypto.js  # Base62 + AES-CTR code generator & verifier
│   ├── scripts/
│   │   └── build-protected.mjs  # Builds protected admin bundles into ../backend/protected_modules
│   ├── package.json
│   └── vite.config.js           # Dev proxy (/api, /uploads -> 127.0.0.1:8000)
├── .gitignore
└── README.md
```

---

## Key Features

### Admin Authentication
- FastAPI backend with salted `scrypt` password hashing and JWT Bearer tokens.
- Endpoints: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password`.
- Configure credentials via `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `JWT_SECRET_KEY` environment variables.

### Lab Inventory & Lending (`/inventory`)
Built for tracking **borrowed lab equipment** (not retail sales):
- **Adaptive Theme:** System / Light / Dark mode powered by `ThemeProvider` (`prefers-color-scheme` aware).
- **State Management:** Reactive UI powered by React Context Providers (`ThemeProvider`, `AuthProvider`, `InventoryProvider`).
- **Insights Dashboard:** Total lab items, available in lab, currently borrowed, overdue returns, due-soon count, availability health bar, and category breakdown.
- **Lab Items CRUD:** Add, edit, and delete lab items with **image upload support** (validated, 5 MB limit).
- **Borrow & Return Tracking:**
  - Issue items with quantity, **optional borrower name**, **optional phone number**, **optional expected return date** (with quick presets), and notes.
  - Automatic `Overdue`, `Due Soon`, `On Time`, and `No Return Date` status calculation.
  - One-click **partial or full return** with automated balance updates.
- **Automated History Log:** Every `BORROWED`, `RETURNED`, and `ADDED` event is logged with balance deltas, borrower details, return dates, and admin username.

### Auth-Gated Certificate & Invoice JS
- `CertificateGenerator` and `InvoiceGenerator` are **excluded** from public Vite chunks.
- Built into `backend/protected_modules/certificate.js` and `backend/protected_modules/invoice.js` via `npm run build:protected`.
- Served exclusively through `GET /api/admin/modules/{name}.js` with JWT authentication (`401` when logged out, `Cache-Control: no-store, private` when logged in).
- Cleared from in-memory cache immediately on logout.

### Certificate Code Generator & Verifier (`/certificate`)
- Integrated **Base62 + AES-CTR** encoder and decoder compatible with legacy `hexhive.neocities.org` codes.
- Generate codes from Certificate IDs with one click, copy or apply directly to the PDF, and verify existing Base62 codes live.

### Invoice Persistence (`/invoice`)
- Save new or update existing invoices in SQLite keyed by invoice number (`inv_no`).
- Retrieve any saved invoice by number (case-insensitive) or browse the **Saved** dropdown to reload it into the form and live preview.
- Endpoints: `GET /api/invoices`, `GET /api/invoices/{inv_no}`, `POST /api/invoices`, `DELETE /api/invoices/{inv_no}`.

---

## Local Development

### 1. Backend (FastAPI)

```bash
python3 -m venv backend/.venv
source backend/.venv/bin/activate
pip install -r backend/requirements.txt

# Start FastAPI on http://127.0.0.1:8000
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive API docs: `http://127.0.0.1:8000/docs`

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install

# Build protected admin modules (certificate.js & invoice.js)
npm run build:protected

# Start dev server on http://localhost:3000
npm run dev
```

Whenever you edit `CertificateGenerator.jsx`, `InvoiceGenerator.jsx`, or their PDF/preview components, re-run `npm run build:protected`.

---

## Environment Variables

Create `backend/.env` (gitignored) for local or cloud configuration:

```env
ADMIN_USERNAME=your_admin_username
ADMIN_PASSWORD=your_strong_password
JWT_SECRET_KEY=your_long_random_secret
CORS_ORIGINS=http://localhost:3000,https://hexhivesolutions.com

# Optional: Supabase (recommended for persistent Storage & Postgres on Render Free)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your_publishable_key
SUPABASE_SECRET_KEY=your_secret_key
SUPABASE_JWKS_URL=https://your-project.supabase.co/auth/v1/.well-known/jwks.json
SUPABASE_STORAGE_BUCKET=inventory-images
```

For the **frontend** when deployed separately:

```env
VITE_API_URL=https://your-backend.onrender.com
```

---

## Running Tests

Run the isolated backend test suite (uses temporary SQLite DBs and upload directories — never modifies your real data):

```bash
backend/.venv/bin/pytest backend/tests -v
```

Covers auth & JWT validation, protected JS module gating, product CRUD + image uploads, lab loans/overdue/partial & full returns, insights, and invoice save/retrieve/update/delete (**28 tests**).

---

## Deploying on Render (Free Tier: 0.1 CPU / 512 MB RAM)

1. **Backend Web Service** (Root Directory: repo root)
   - **Build Command:** `pip install -r backend/requirements.txt`
   - **Start Command:** `uvicorn backend.main:app --host 0.0.0.0 --port $PORT --workers 1`
   - **Health Check Path:** `/api/health`
   - Set `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `JWT_SECRET_KEY`, `CORS_ORIGINS`, and Supabase variables in Render's Environment tab.
   - Run `backend/supabase_schema.sql` once in your Supabase SQL Editor to create the persistent Postgres tables.
2. **Frontend Static Site** (Root Directory: `frontend`)
   - **Build Command:** `npm install && npm run build`
   - **Publish Directory:** `build`
   - Set `VITE_API_URL` to your Render backend URL.

*(Note: Render Free has an ephemeral filesystem — use Supabase/external Postgres + Storage for persistent data across restarts.)*
