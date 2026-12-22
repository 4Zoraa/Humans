# Architecture & Foundation Guide (Phases 1–3)

## 1. Overview

The **Humans** application is designed as a modular monorepo containing a modern React client and a scalable NestJS REST API backend. Phase 1 establishes the operational, architectural, and tooling foundations for subsequent feature implementation.

## 2. Monorepo Architecture

```
humans/
â”œâ”€â”€ frontend/               # React SPA with Vite & Tailwind CSS
â”œâ”€â”€ backend/                # NestJS REST API with Prisma ORM
â”œâ”€â”€ docs/                   # Architectural & development documentation
â”œâ”€â”€ .env.example            # Master environment configuration template
â”œâ”€â”€ .gitignore              # Repository version control ignore rules
â”œâ”€â”€ package.json            # Root workspace scripts and configuration
â””â”€â”€ README.md               # Quick-start and setup documentation
```

### Key Principles

1. **Separation of Concerns**: Frontend and backend are completely decoupled into standalone projects with their own dependencies, build pipelines, and runtimes.
2. **Standardized Contracts**: The backend exposes all endpoints under `/api/v1` with consistent response and error envelope shapes.
3. **Environment Isolation**: Secrets and environment configurations are decoupled from source code; placeholder templates are provided via `.env.example`.
4. **Scope Discipline**: Phases 1–3 deliver the foundation, database architecture, and backend authentication. Document management, reporting, Google Drive integration, and the authenticated frontend are deferred to Phases 4–5.

## 3. Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend Runtime** | React 18 + TypeScript | UI component framework with static type safety |
| **Frontend Tooling** | Vite 5 | Rapid bundling, HMR, and build optimization |
| **Frontend Styling** | Tailwind CSS 3 | Utility-first responsive design framework |
| **Frontend Navigation** | React Router 6 | Client-side declarative routing |
| **Frontend Icons** | Lucide React | Clean, tree-shakeable UI icons |
| **Backend Framework** | NestJS 10 | Progressive, structured Node.js framework |
| **Backend Language** | TypeScript | Strong typing across modules, DTOs, and services |
| **Backend Database ORM** | Prisma 5 | Type-safe query engine and database schema migration |
| **Target Database** | MySQL 8 | Relational data persistence |
| **Testing** | Jest + Supertest | Unit and end-to-end testing |

## 4. Backend Foundations

- **Global Prefix**: All REST endpoints are prefixed with `/api/v1`.
- **CORS Support**: Configured to accept traffic from the development frontend (`http://localhost:5173`).
- **Validation**: Global `ValidationPipe` with payload transformation and whitelist filtering.
- **Error Handling**: Centralized `HttpExceptionFilter` preventing internal stack traces or environment variables from leaking to consumers.
- **Health Check**: Accessible at `GET /api/v1/health`.


## 5. Authentication & Authorization (Phase 3)

### Token Model
- **Access token**: short-lived JWT (`15m` default) containing `sub`, `role`, `sid`, `jti`, `iss`, and `aud`.
- **Refresh token**: opaque 48-byte base64url value. Only its SHA-256 hash is stored in `sessions.token_hash`.
- **Session family**: every refresh chain shares `token_family` and an absolute `family_expires_at` cap.
- **Rotation**: each refresh revokes the consumed session and creates a successor in the same family. Reuse of a revoked token revokes the entire family, except inside the bounded grace window below.
- **7-second grace (SEC-06)**: when a refresh token was revoked as `ROTATED` less than 7 seconds ago, its successor exists in the same family, is unrevoked and unexpired, and the user is still active, the request is answered with an access token for the successor session only. No refresh cookie is written, no session row is created or rotated, and the family is **not** revoked. This covers multi-tab refresh races. It is distinct from ordinary reuse detection: once the window closes (or any successor condition fails), reuse revokes the family with `REUSE_DETECTED`.
- **Cookies**: refresh token is `HttpOnly` and scoped to `/api/v1/auth`; CSRF token is readable by the client. Refresh requires a matching `X-CSRF-Token` header (double-submit).

### Bootstrap & Password Flows
- `POST /auth/initial-admin` is gated by `INITIAL_ADMIN_SETUP_SECRET`, serialized in a transaction, and permanently disabled via `system_settings.initial_admin_completed`.
- Public registration creates `USER` accounts only; it can be disabled later without changing the data model.
- Admin-initiated reset tokens are random, stored hashed, expire after 60 minutes, and are single-use.
- Password changes revoke all other sessions. Login and reset responses avoid account enumeration.

### Guards & Errors
- Global `ThrottlerGuard` applies a configurable global request limit.
- Global `JwtAuthGuard` validates the bearer token and confirms the session is still active.
- Global `RolesGuard` enforces `@Roles()` metadata; `@Public()` opts routes out of authentication.
- Login throttling is keyed by IP + username and configured through `LOGIN_THROTTLE_LIMIT` / `LOGIN_THROTTLE_TTL_MS`.
- Error responses use `{ statusCode, code, error, message, timestamp, path }` with stable codes such as `INVALID_CREDENTIALS`, `SESSION_REVOKED`, `SETUP_ALREADY_COMPLETED`, and `RATE_LIMITED`.

### Deferred
- Google OAuth, Google Drive upload/download, and the authenticated frontend are not part of Phase 3.

## 6. Rate Limiting Architecture (SEC-04)

- **Global throttler**: `ThrottlerGuard` (registered as a global guard) applies `THROTTLE_LIMIT` requests per `THROTTLE_TTL_MS` (default 100 per 60 s) **per route and per client IP**, using the client address derived from `req.ip` and the one-proxy-hop `TRUST_PROXY` rule.
- **Endpoint overrides**: `@Throttle` tightens auth routes (register, initial-admin, login, refresh, reset-password) and attachment upload; each value can be tuned with `THROTTLE_AUTH_*` / `THROTTLE_UPLOAD_*` environment variables.
- **Login failure buckets**: `LoginThrottleService` keeps a fixed-window counter per `IP + username` (default 5 failures per 60 s), with pending reservations for in-flight attempts and a hard bucket cap (`LOGIN_THROTTLE_MAX_BUCKETS`, default 10 000) followed by LRU eviction.
- **Storage**: in-memory only, inside the backend process (the library's default throttler storage plus a `Map` for login buckets). No external or distributed store is used.
- **Limitations**: counters are per process, so the architecture assumes a single backend replica; throttler storage keys are retained for the process lifetime (slow memory growth); bucket eviction under extreme key churn can reset a counter; there is no persistent account lockout, only time-window throttling; and limits are per route, not an aggregate client budget.
- **When to reconsider shared storage**: if the backend must run with more than one replica, if a global per-account lockout across source IPs becomes a requirement, or if in-process memory/consistency limits are observed in practice. Until then, in-memory throttling is the intended design.
