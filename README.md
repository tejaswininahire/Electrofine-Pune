# Electrofine — Smart E-Waste Management (MERN Migration)

Electrofine is an e-waste collection and consultancy web application migrated from PHP/XAMPP to a **React + Vite** frontend, **Node.js + Express** REST API backend, and **MySQL / MariaDB** database.

---

## 1. Tech Stack

- **Frontend:** React `19.3`, Vite `8.4`, React Router `7.18` (`client/`)
- **Backend:** Node.js, Express `5.3`, `express-session`, `express-mysql-session`, `helmet`, `cors`, `express-rate-limit`, `bcryptjs`, `nodemailer` (`server/`)
- **Database:** MySQL / MariaDB via `mysql2/promise`
- **Testing & Linting:** Node built-in test runner (`server/tests/`), `oxlint` (`client/`), Playwright E2E (`e2e/`)

---

## 2. Folder Structure

```text
02_MERN_Migration/
├── client/                     # React + Vite frontend
│   ├── public/                 # Static images (/assets) & certificates (/certificates)
│   ├── src/
│   │   ├── api/                # Fetch wrapper & role-specific API modules
│   │   ├── components/         # ProtectedRoute & role layouts (Public, Customer, Collector, Manager, Admin, Superadmin)
│   │   ├── context/            # AuthContext (in-memory user & CSRF state)
│   │   ├── pages/              # Public, Auth, Customer, Collector, Manager, Admin pages
│   │   ├── styles/             # Global CSS
│   │   └── utils/              # Role constants & default route helpers
│   ├── .env.example
│   └── package.json
├── database/
│   └── greencycle_db_schema.sql  # Structure-only SQL schema for local development
├── server/                     # Node.js + Express backend
│   ├── migrations/             # Incremental SQL migrations (001–004)
│   ├── src/
│   │   ├── config/             # env, db pool, session store, mailer
│   │   ├── controllers/        # Route handlers
│   │   ├── middleware/         # auth, csrf, rbac, rateLimit, error handlers
│   │   ├── routes/             # /api/* route definitions
│   │   ├── services/           # Business logic & transactions
│   │   ├── templates/emails/   # HTML/text email templates
│   │   └── utils/              # Password hashing & crypto helpers
│   ├── tests/                  # Backend integration test suites (15 files / 69 tests)
│   ├── .env.example
│   └── package.json
├── e2e/
│   └── mern.spec.ts            # Playwright cross-role E2E regression suite
├── playwright.config.ts
├── eslint.config.mjs
├── .gitignore
└── package.json                # Root Playwright E2E runner
```

---

## 3. Prerequisites

- **Node.js** (v20+ recommended; tested on Node `24.14.0` / npm `11.9.0`)
- **MySQL 8.x** or **MariaDB 10.4+** (local XAMPP MariaDB `10.4.32` supported)
- **Google Chrome / Chromium** (for running Playwright E2E tests)

---

## 4. Team Onboarding & Installation

Follow this sequence when setting up a fresh clone locally:

1. **Clone the repository** and open `02_MERN_Migration/`.
2. **Install dependencies** in root, `client/`, and `server/`.
3. **Create and import the local database schema** (see [Section 6](#6-database-setup--migrations)).
4. **Create local environment files** from `.env.example` (see [Section 5](#5-environment-configuration)).
5. **Start the backend and frontend** in separate terminals (see [Section 7](#7-running-the-application-locally)).

Root, `client/`, and `server/` each have their own `package.json` and `package-lock.json`. Install dependencies cleanly using `npm ci` in all three folders:

```powershell
# 1. Root (Playwright E2E runner)
npm ci

# 2. Frontend
cd client
npm ci

# 3. Backend
cd ..\server
npm ci
```

---

## 5. Environment Configuration

Every developer must create their own local `server/.env` and `client/.env` from the corresponding `.env.example` templates and fill in their own local values. **Never commit `.env` files.**

> **Note:** SMTP credentials are only required for email functionality (account verification, password reset, staff setup, and pickup schedule emails). Placeholder values in `.env.example` do not enable email sending.

### Backend (`server/.env`)

Copy `server/.env.example` to `server/.env`:

| Variable | Description | Example / Notes |
| :--- | :--- | :--- |
| `NODE_ENV` | Runtime mode | `development` (or `production` behind HTTPS reverse proxy) |
| `PORT` | Express listen port | `5000` |
| `CLIENT_ORIGIN` | Allowed frontend origin (CORS & email links) | `http://localhost:5173` |
| `DB_HOST` | MySQL/MariaDB hostname | `localhost` |
| `DB_PORT` | MySQL/MariaDB port | `3306` |
| `DB_USER` | Database username | `root` |
| `DB_PASSWORD` | Database password | Leave empty only if local dev DB has no password |
| `DB_NAME` | Target database name | `greencycle_db` |
| `SESSION_SECRET` | Express session signing secret | **Required, >= 16 chars** (use a long random string) |
| `SMTP_HOST` | SMTP server host | e.g. `smtp.gmail.com` |
| `SMTP_PORT` | SMTP port | `587` (STARTTLS) or `465` (SSL) |
| `SMTP_SECURE` | TLS mode (`false`/`tls` for 587; `true`/`ssl` for 465) | `false` or `tls` for Gmail port `587` |
| `SMTP_USER` | SMTP login email/username | Your SMTP account address |
| `SMTP_PASS` | SMTP password / app password | **Never commit** |
| `SMTP_FROM` | Sender email address | e.g. `no-reply@example.com` |
| `SMTP_FROM_NAME` | Sender display name | `Electrofine Recycling Pvt. Ltd.` |

#### Gmail SMTP Guidance (Port 587)

- Use `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, and `SMTP_SECURE=false` (or `SMTP_SECURE=tls` — do **not** use `true` with port `587`).
- Generate a **16-character Google App Password** (requires 2-Step Verification on your Google account) for `SMTP_PASS` instead of your regular Gmail password.
- Keep `SMTP_PASS` strictly inside your local `server/.env`.
- **Note:** `nodemon` watches `.js`/`.json` files, not `.env`. If you edit `server/.env` while `npm run dev` is running, type `rs` + Enter (or restart the server) so it reloads the updated variables.

### Frontend (`client/.env`, optional in development)

If omitted, `client/src/api/client.js` defaults to `http://localhost:5000/api`. To override, copy `client/.env.example` to `client/.env`:

- `VITE_API_BASE_URL=http://localhost:5000/api` (use `/api` when building behind a same-origin Nginx reverse proxy).

---

## 6. Database Setup & Migrations

### First-Time Local Setup (Structure-Only Schema)

1. Start local **MySQL / MariaDB** using XAMPP (or another compatible MySQL/MariaDB installation).
2. Open **phpMyAdmin** (or a MySQL client) and create an empty database named `greencycle_db`.
3. Select `greencycle_db` in phpMyAdmin and import `database/greencycle_db_schema.sql`.
4. This SQL file contains **only the database structure**, not production or user records.

### Migrations (`server/migrations/`)

The exported `database/greencycle_db_schema.sql` already includes the structural changes represented by migrations `001`–`004`:

1. `001_phase2b_sessions_and_verification.sql` — `sessions` table and `users.verification_token_expires`.
2. `002_add_users_auth_version.sql` — `users.auth_version`.
3. `003_add_pickup_requests_assigned_collector_id.sql` — `pickup_requests.assigned_collector_id` (foreign key to `users.user_id`).
4. `004_add_pickup_requests_qr_token_hash.sql` — `pickup_requests.qr_token_hash` and `pickup_requests.qr_token_expires`.

**Important:** For a fresh local setup using `database/greencycle_db_schema.sql`, **do NOT execute migrations `001`–`004` again**. Re-running them on the imported schema may cause duplicate-column, index, or constraint errors.

These migration files are retained in `server/migrations/` for reference and schema history. Any future migration must be reviewed before execution.

---

## 7. Running the Application Locally

Start the backend and frontend in separate terminals:

```powershell
# Terminal 1 — Backend API (http://localhost:5000)
cd server
npm run dev
```

```powershell
# Terminal 2 — Frontend Dev Server (http://localhost:5173)
cd client
npm run dev
```

Verify API & database health at `http://localhost:5000/api/health`.

---

## 8. Linting, Building & Testing

```powershell
# Frontend lint (oxlint)
cd client
npm run lint

# Frontend production build (outputs to client/dist/)
cd client
npm run build

# Backend integration tests (15 suites / 69 tests)
cd server
npm test

# Playwright E2E tests (starts isolated API on :5055 and Vite on :5174)
# Run from 02_MERN_Migration/
npx playwright test
```

---

## 9. User Roles & Security Architecture

### Six Application Roles

1. **`individual`:** Public homepage landing (`/`) after login; Customer Portal (`/dashboard`, `/request-pickup`, `/my-requests`, `/notifications`, `/feedback`, `/profile`, `/change-password`) scoped to own records.
2. **`business`:** Shared Customer Portal with full parity to `individual`, scoped to own business records.
3. **`collector`:** Restricted staff portal (`/collector/dashboard`, `/collector/pickups`, `/collector/scan`, `/collector/notifications`, `/collector/profile`); manages only assigned pickups (`assigned_collector_id`), updates allowed statuses, and generates/verifies 24h QR tokens without exposing customer PII.
4. **`manager`:** Operational management (`/manager/dashboard`, `/manager/requests`, `/manager/feedback`, `/manager/notifications`, `/manager/profile`); analytics, filtering/CSV export, scheduling, rejecting, collector assignment, schedule email resend, and feedback review.
5. **`admin`:** Admin portal (`/admin/*`); full Manager capabilities plus `/admin/activity-logs` and `/admin/staff` (creating `collector`/`manager` staff accounts and resending setup invites).
6. **`superadmin`:** Strict PHP parity via `/superadmin/*`, sharing Admin/Manager operational, activity-log, and staff-management tools.

### Security Controls

- **Sessions:** `express-session` stored in MySQL (`sessions` table) via `electrofine.sid` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` in production HTTPS). Session IDs regenerate on login and destroy on logout.
- **Session Invalidation (`auth_version`):** `requireAuth` checks `req.session.authVersion === users.auth_version` on every protected request; password resets and changes increment `auth_version` atomically.
- **Password Compatibility:** `bcryptjs` verifies both legacy PHP `$2y$` and `$2b$` hashes, upgrading transparently on login.
- **CSRF Protection:** Synchronizer-token validation (`X-CSRF-Token` header via `crypto.timingSafeEqual`) on all non-GET `/api/*` requests; CSRF token is stored in React/JS memory only (never `localStorage`) and rotates on login.
- **RBAC & Rate Limiting:** Backend `requireRole()` enforces permissions from DB-loaded `req.user.user_type`; `express-rate-limit` protects login, registration, verification resend, password reset, and password change endpoints.

---

## 10. Known Limitations & Excluded Features

- **E-Waste Segregation Tool (TensorFlow.js / Python ML model):** Intentionally excluded from the MERN migration.
- **Profile Photo Upload:** Not implemented (`users` table has no avatar column; UI displays initials fallback).
- **Remember-Me:** Omitted in this release (24-hour session TTL).
- **Superadmin-Only Governance Settings:** Staff activation/deactivation and system-settings UI are not included (strict PHP parity).

---

## 11. Git Collaboration & Security Reminders

- `database/greencycle_db_schema.sql` is an intentionally tracked, **structure-only** schema file for local onboarding.
- **Never commit** personal database backups, SQL exports containing real records, `server/.env`, `client/.env`, `.env.*` files, SMTP credentials, or `SESSION_SECRET`.
- Keep `node_modules/`, `client/dist/`, `test-results/`, and `playwright-report/` untracked (excluded by `.gitignore`).
- Before staging files (`git add`), run `git status` to verify no `.env` or private backup files appear as untracked.
