# Humans Application

A modern, full-stack application foundation built with React, Vite, Tailwind CSS, NestJS, and Prisma ORM.

---

## 1. Project Overview

The Humans application is structured as a clean, maintainable monorepo separating client-side presentation from server-side business logic and persistence. 

This repository currently implements **Phases 1-4**. Phases 1 and 2 provide the project foundation and the full MySQL/Prisma data architecture. Phase 3 adds production-oriented backend authentication:

- Independent frontend and backend application runtimes
- Centralized environment variable management
- Responsive CSS foundations with Tailwind CSS
- Modular NestJS backend structure with global error handling and validation
- Prisma ORM with MySQL, complete domain schema, and safe migrations
- Argon2id password hashing, access JWTs, rotating opaque refresh tokens, session families, and reuse detection
- HttpOnly refresh cookies with CSRF double-submit protection
- Role-based access control groundwork (`ADMIN` / `USER`)
- One-time initial admin bootstrap, login history, password change, and admin-initiated password reset
- Rate limiting and security headers

---

## 2. Technology Stack

### Frontend
- **Framework**: React 18
- **Language**: TypeScript
- **Build Tool / Bundler**: Vite 5
- **Styling**: Tailwind CSS
- **Routing**: React Router DOM (v6)
- **Icons**: Lucide React

### Backend
- **Framework**: NestJS 10
- **Runtime**: Node.js (v18+)
- **Language**: TypeScript
- **Architecture**: REST API with modular controllers, services, and DTOs
- **ORM**: Prisma ORM 5
- **Database Engine**: MySQL 8 or compatible

---

## 3. Folder Structure

```
humans/
├── frontend/                     # Client application
│   ├── public/                   # Static public assets
│   ├── src/
│   │   ├── assets/               # Image and media assets
│   │   ├── components/           # Reusable UI components (Button, Card, Badge)
│   │   ├── features/             # Domain feature modules (Phase 2+)
│   │   ├── hooks/                # Custom React hooks (e.g. useHealthCheck)
│   │   ├── layouts/              # Reusable page layouts (MainLayout)
│   │   ├── pages/                # Route view components (HomePage, NotFoundPage)
│   │   ├── routes/               # Declarative client-side route definitions
│   │   ├── services/             # HTTP clients and API services
│   │   ├── styles/               # Global CSS and Tailwind configurations
│   │   ├── types/                # TypeScript shared type definitions
│   │   ├── utils/                # Utility functions (cn styling helper)
│   │   ├── App.tsx               # Root application component
│   │   └── main.tsx              # Application entry point
│   ├── index.html                # HTML template
│   ├── package.json              # Frontend package definitions
│   ├── tsconfig.json             # Frontend TypeScript configuration
│   └── vite.config.ts            # Vite bundler configuration
│
├── backend/                      # Server application
│   ├── src/
│   │   ├── common/               # Global filters, interceptors, pipes
│   │   ├── config/               # Configuration module and environment loading
│   │   ├── health/               # Availability check module (/api/v1/health)
│   │   ├── prisma/               # Prisma service and module
│   │   ├── app.module.ts         # Root backend module
│   │   └── main.ts               # Backend bootstrapping entry point
│   ├── prisma/
│   │   └── schema.prisma         # Prisma schema with MySQL provider
│   ├── test/                     # End-to-end integration test suites
│   ├── nest-cli.json             # NestJS CLI configuration
│   ├── package.json              # Backend package definitions
│   └── tsconfig.json             # Backend TypeScript configuration
│
├── docs/                         # Architecture and foundation documentation
├── .env.example                  # Environment configuration template
├── .gitignore                    # Git ignore file
├── package.json                  # Root monorepo workspace scripts
└── README.md                     # Project documentation
```

---

## 4. Prerequisites

Ensure the following tools are installed on your environment:
- **Node.js**: `v18.0.0` or higher (verified on Node `v24.x`)
- **npm**: `v9.0.0` or higher (verified on npm `v11.x`)
- **MySQL Server**: MySQL 8.x or compatible database instance

---

## 5. Installation Instructions

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd humansz
   ```

2. **Install all dependencies across the monorepo**:
   ```bash
   npm install
   ```
   *Alternatively, install each workspace independently:*
   ```bash
   cd frontend && npm install
   cd ../backend && npm install
   ```

3. **Generate Prisma Client**:
   ```bash
   npm run prisma:generate --prefix backend
   ```

---

## 6. Environment Setup

Copy `.env.example` to `.env` in the root and in the respective workspace directories if configuring independently:

```bash
cp .env.example .env
```

### Configuration Variables

| Variable | Description | Default / Example |
|---|---|---|
| `DATABASE_URL` | MySQL connection string | `mysql://humans_user:humans_password@localhost:3306/humans_db` |
| `FRONTEND_URL` | Allowed CORS origin for client app | `http://localhost:5173` |
| `BACKEND_PORT` | Port for the NestJS server | `3000` |
| `NODE_ENV` | Application environment mode | `development` |
| `APP_TIMEZONE` | Display timezone for timestamps | `Asia/Jakarta` |
| `JWT_ACCESS_SECRET` | Access token signing secret (32+ bytes; required in production) | *(Placeholder string)* |
| `JWT_REFRESH_SECRET` | Reserved refresh-token signing secret | *(Placeholder string)* |
| `JWT_ACCESS_TTL` | Access token lifetime | `15m` |
| `JWT_REFRESH_TTL` | Refresh session lifetime | `1d` |
| `JWT_REFRESH_REMEMBER_TTL` | Refresh lifetime with “remember me” | `30d` |
| `INITIAL_ADMIN_SETUP_SECRET` | One-time secret header for initial admin creation | *(Placeholder string)* |
| `COOKIE_SECURE` | Send cookies over HTTPS only | `false` in dev, `true` in production |
| `COOKIE_SAME_SITE` | Cookie SameSite policy | `lax` |
| `COOKIE_DOMAIN` | Optional cookie domain | *(empty)* |
| `LOGIN_THROTTLE_LIMIT` | Failed/successful login attempts per IP+username window | `5` |
| `LOGIN_THROTTLE_TTL_MS` | Login throttle window | `60000` |
| `THROTTLE_LIMIT` | Global request limit per window | `100` |
| `THROTTLE_TTL_MS` | Global throttle window | `60000` |
| `TRUST_PROXY` | Trust exactly one proxy hop when enabled. Accepts `true`, `false`, `1`, `0`, `yes`, `no`, `on`, `off` (trimmed, case-insensitive); unset means `false`; empty or unrecognized values abort startup | `1` behind a proxy (Compose sets `true`), `false` locally |
| `GOOGLE_CLIENT_ID` | Placeholder for Google OAuth client ID (deferred) | *(Placeholder string)* |
| `GOOGLE_CLIENT_SECRET` | Placeholder for Google OAuth client secret (deferred) | *(Placeholder string)* |
| `GOOGLE_REDIRECT_URI` | Placeholder for Google OAuth redirect | `http://localhost:3000/api/v1/auth/google/callback` |
| `TOKEN_ENCRYPTION_KEY` | Placeholder for token encryption (deferred) | *(Placeholder string)* |

> **Important**: Never commit `.env` files with actual secrets to version control. The `.gitignore` file is pre-configured to exclude all `.env` files.

---

## 7. MySQL Configuration Overview

The backend uses Prisma ORM configured for MySQL.

### Connection URL Format
```
mysql://<USER>:<PASSWORD>@<HOST>:<PORT>/<DATABASE>?sslmode=prefer
```

### Database Status
Phase 2 defines the complete domain schema (users, sessions, documents, files, revisions, dispositions, organization profiles, templates, notifications, activity/login history, import/export jobs). Phase 3 extends it with `password_reset_tokens`, `system_settings`, session `family_expires_at`/`revoked_reason`, and additional login-history events. Apply migrations with:

```bash
npm run prisma:migrate:deploy --prefix backend
```

### Authentication API (Phase 3)
All routes use the `/api/v1` prefix.

| Method | Path | Access | Purpose |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Create a `USER` account |
| `POST` | `/auth/initial-admin` | Public + setup secret | Create the one-time initial `ADMIN` |
| `POST` | `/auth/login` | Public | Authenticate and set refresh/CSRF cookies |
| `POST` | `/auth/refresh` | Refresh cookie + CSRF header | Rotate refresh token and issue a new access token |
| `POST` | `/auth/logout` | Bearer | Revoke the current session |
| `POST` | `/auth/logout-all` | Bearer | Revoke all sessions for the user |
| `POST` | `/auth/change-password` | Bearer | Change password and revoke other sessions |
| `GET` | `/auth/me` | Bearer | Return the current safe user profile |
| `POST` | `/auth/admin-reset-initiate` | Bearer + `ADMIN` | Issue a one-time password reset token |
| `POST` | `/auth/reset-password` | Public + reset token | Complete an admin-initiated reset |

Security notes:
- Passwords are hashed with Argon2id.
- Access tokens are short-lived JWTs (`15m` default).
- Refresh tokens are opaque, stored only as SHA-256 hashes, rotated on every use, and grouped into session families. Reuse of a revoked token revokes the whole family, with one bounded exception: a 7-second multi-tab grace window. If the token was revoked by rotation less than 7 seconds ago and its successor session is still healthy, the request receives an access token only (no new refresh cookie, no rotation, no family revocation). Outside that window, reuse is treated as theft and revokes the family.
- Refresh cookie is `HttpOnly`, `SameSite=Lax` by default, scoped to `/api/v1/auth`. CSRF uses a double-submit cookie plus `X-CSRF-Token`.
- Login errors are intentionally generic (`INVALID_CREDENTIALS`) to avoid account enumeration.
- Google Drive integration and OAuth remain deferred to a later phase.

---

## 8. Development Commands

### Start Frontend Independently
Runs the Vite development server with Hot Module Replacement (HMR) at `http://localhost:5173`:
```bash
npm run dev:frontend
```
*(Or inside `frontend/`: `npm run dev`)*

### Start Backend Independently
Runs the NestJS development server with watch mode at `http://localhost:3000`:
```bash
npm run dev:backend
```
*(Or inside `backend/`: `npm run start:dev`)*

---

## 9. Health Endpoint Verification

To verify that the backend is operational:

```bash
curl http://localhost:3000/api/v1/health
```

Expected JSON response:
```json
{
  "status": "ok",
  "service": "humans-backend"
}
```

---

## 10. Build Commands

### Build Frontend for Production
Type-checks TypeScript and compiles production assets into `frontend/dist`:
```bash
npm run build:frontend
```

### Build Backend for Production
Compiles the NestJS application into `backend/dist`:
```bash
npm run build:backend
```

### Run Tests and Linters
```bash
npm run test
npm run test:e2e --prefix backend
npm run lint
```

End-to-end tests run serially against the test database configured in `backend/test/setup-env.ts` (`humans_test`). Apply migrations to it once:

```bash
mysql -uroot -e "CREATE DATABASE IF NOT EXISTS humans_test"
$env:DATABASE_URL="mysql://root:@localhost:3306/humans_test"; npx prisma migrate deploy --schema backend/prisma/schema.prisma
```
