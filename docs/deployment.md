# Deployment Guide

Single-host deployment: nginx serves the SPA and proxies `/api/` to one NestJS
backend; MySQL 8 stores data; attachments live in the connected Google Drive
account.

```
Browser ──HTTPS──> TLS terminator ──HTTP──> frontend (nginx :80) ──/api/──> backend (:3000)
                                                   │                          │
                                                   └── SPA static files       └── MySQL 8
```

> **One backend replica only.** Throttling, login buckets and the retention
> scheduler are in-process. Do not scale the `backend` service.

## Prerequisites

- Docker Engine 24+ with Compose v2 (or an equivalent Node 22 + nginx + MySQL 8 host setup).
- A domain name and TLS termination in front of the stack.
- A Google Cloud OAuth client for Drive (see `README.md`).
- `backend/prisma/migrations` present in the checkout (5 migrations at the time of writing).

## Configuration checklist

Create `.env` in the repository root from `.env.example` (never commit it) and
set at minimum:

| Variable | Production guidance |
|---|---|
| `NODE_ENV` | Supported values: `development`, `test`, `production` (trimmed, case-insensitive). Compose sets `production`. If missing it defaults to `development` with a startup warning; empty or unsupported values abort startup. |
| `DATABASE_URL` | Overridden by Compose; only needed for non-Compose runs |
| `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD` | Required by `docker-compose.yml` |
| `FRONTEND_URL` | The public HTTPS origin, e.g. `https://letters.example.com` |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `INITIAL_ADMIN_SETUP_SECRET`, `TOKEN_ENCRYPTION_KEY` | 32+ random bytes each; the app refuses to boot in production with placeholders |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth client |
| `GOOGLE_REDIRECT_URI` | `https://<domain>/api/v1/storage/google/callback` |
| `COOKIE_SECURE` | Accepted true values: `true`, `1`, `yes`, `on` (trimmed, case-insensitive); accepted false values: `false`, `0`, `no`, `off`. Unset defaults to `true` in production and `false` elsewhere. In production, false-like, empty, whitespace-only, or unrecognized values abort startup. |
| `COOKIE_SAME_SITE` | `lax` (default) |
| `TRUST_PROXY` | Accepted values: `true`, `false`, `1`, `0`, `yes`, `no`, `on`, `off` (trimmed, case-insensitive). Unset defaults to `false`; empty, whitespace-only, or unrecognized values abort startup. When enabled, exactly one proxy hop is trusted. Compose sets `true` because nginx is the direct peer. |
| `JSON_BODY_LIMIT` | Default `2mb`; transport limit, not a storage limit |
| `DRIVE_MAX_UPLOAD_BYTES` | ≤ `client_max_body_size` in `deploy/nginx.conf` (32 MB) and ≤ 64 MiB hard ceiling |

Generate secrets, for example: `openssl rand -base64 48`.

## First deployment

```bash
# 1. Build images (repository root; the monorepo uses one root lockfile)
docker compose build

# 2. Apply migrations BEFORE starting the backend (uses the migrate target)
docker compose --profile tools run --rm migrate

# 3. Optional: seed development data (never in production)
#    docker compose --profile tools run --rm migrate npx prisma db seed

# 4. Start the stack
docker compose up -d

# 5. Create the first admin (replace with your chosen credentials)
curl -X POST https://<domain>/api/v1/auth/initial-admin \
  -H "Content-Type: application/json" \
  -H "X-Initial-Admin-Secret: <INITIAL_ADMIN_SETUP_SECRET>" \
  -d '{"username":"admin","password":"<strong-password>","confirmPassword":"<strong-password>"}'

# 6. Connect Google Drive as admin (browser): Pengaturan -> Penyimpanan
```

## HTTPS

Terminate TLS in front of the stack. Example with Caddy on the same host:

```
letters.example.com {
    reverse_proxy 127.0.0.1:80
}
```

Or use a cloud load balancer. Forward `Host`, `X-Forwarded-For` and
`X-Forwarded-Proto`. `COOKIE_SECURE=true` requires HTTPS, otherwise the browser
drops the auth cookies.

> **One proxy hop only.** `TRUST_PROXY` trusts exactly one hop: the nginx
> container directly in front of the backend. A TLS terminator or load balancer
> in front of nginx is a second hop, and with one trusted hop every client
> appears as the terminator's IP in throttling, login lockout, and audit logs.
> Terminate TLS at nginx, or configure nginx `real_ip` for the terminator.
> Never publish the backend port while proxy trust is enabled: a directly
> reachable backend would accept client-supplied `X-Forwarded-For` values.

## Upgrades

```bash
# 1. Mandatory backup (see docs/operations.md)
# 2. Apply migrations (backup first!)
docker compose --profile tools run --rm migrate
# 3. Rebuild and restart
docker compose build
docker compose up -d
# 4. Smoke test (below)
```

## Rollback

- **Code only (no schema change):** check out/tag the previous release, `docker compose build && docker compose up -d`.
- **After a migration:** Prisma migrations are forward-only. Roll back by restoring the pre-deploy database backup (downtime), or ship a forward-fix. Never edit an applied migration.
- **Never** run `docker compose down -v`: it deletes the MySQL volume.

## Smoke tests after every deployment

```bash
curl -fsS https://<domain>/api/v1/health          # {"status":"ok"}
curl -fsS https://<domain>/                          # SPA HTML
# Browser: login, create a document, upload/download an attachment, open /pengaturan
```

Admin diagnostics: `GET /api/v1/admin/health` with an admin token.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `503` from `/api/v1/health` | MySQL down or `DATABASE_URL` wrong |
| Login succeeds but the session is lost | `COOKIE_SECURE=true` without HTTPS, or `FRONTEND_URL` mismatch |
| `413` on uploads | Proxy `client_max_body_size` below the business limit |
| Drive callback `reason=state` | Expired/replayed state, or `GOOGLE_REDIRECT_URI` mismatch |
| Backend exits at boot in production | Placeholder/short secrets, or an empty/unsupported `NODE_ENV` (config validation aborts startup) |
| All clients share one IP in throttling | `TRUST_PROXY` not enabled behind the proxy, or more than one proxy hop (TLS terminator/LB) in front of nginx |
