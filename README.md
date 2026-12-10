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

## 4. Installation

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

Copy the `.env.example` templates and fill in your own local values. **Never commit `.env` files.**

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

### Prerequisite: Base Database Schema

The files in `server/migrations/` are **incremental migrations**, not a full initial schema. Ensure the base `greencycle_db` schema (containing `users`, `pickup_requests`, `contact_requests`, `notifications`, `feedback`, `password_resets`, `activity_logs`, `collection_agents`, `rate_limits`, `user_stats`) is already imported into your local MySQL/MariaDB server before running migrations.

### Migrations (`server/migrations/`)

Take a database backup first, then apply the four SQL migrations in order (each is meant to run once):

1. `001_phase2b_sessions_and_verification.sql` — Creates the `sessions` table required by `express-mysql-session` and adds `users.verification_token_expires`.
2. `002_add_users_auth_version.sql` — Adds `users.auth_version` (`INT(11) UNSIGNED NOT NULL DEFAULT 1`) for O(1) session invalidation on password changes/resets.
3. `003_add_pickup_requests_assigned_collector_id.sql` — Adds `pickup_requests.assigned_collector_id` (nullable FK to `users.user_id`) while preserving legacy `assigned_to`.
4. `004_add_pickup_requests_qr_token_hash.sql` — Adds `pickup_requests.qr_token_hash` and `qr_token_expires` for hashed 24-hour collector QR verification.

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

- **Never commit** `server/.env`, `client/.env`, `.env.*` files, SMTP credentials, `SESSION_SECRET`, or `.sql` database dumps/backups.
- Keep `node_modules/`, `client/dist/`, `test-results/`, and `playwright-report/` untracked (excluded by `.gitignore`).
- Before staging files (`git add`), run `git status` to verify no `.env` or private backup files appear as untracked.
