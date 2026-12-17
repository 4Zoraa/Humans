# Operations Runbook

Backups, restore drills, migrations, retention and Google Drive recovery.

> **Destructive command warning:** `docker compose down -v` deletes the MySQL
> volume (`humans_mysql_data`) and all database data. Never use it during normal
> operations, upgrades or rollbacks.

## 1. Database backup

Run on the host that holds the database (never during planning/testing in this
repo, and never against `humans_db` from a development machine):

```bash
# From the host (no credentials on the command line; use a defaults file):
dump="humans_$(date +%F_%H%M).sql.gz"

mysqldump --defaults-extra-file=/root/.my.cnf \
  --single-transaction --routines --triggers --events \
  --databases humans_db | gzip > "$dump"

sha256sum "$dump" > "$dump.sha256"
gzip -t "$dump"            # integrity
test -s "$dump"            # exists and non-zero
```

- Store backups off-host, encrypted at rest, access-controlled.
- A dump is only trustworthy after a successful restore (section 3).
- Keep a pre-deploy snapshot before every migration.

## 2. Backup retention guidance

- Daily backups for 14–30 days.
- Pre-deployment snapshots until the next successful deployment.
- Quarterly restore drills.
- Do not prune the last backup that predates an applied migration.

## 3. Restore drill (test database only)

Never restore a production dump onto a development machine (real data would
leave the production boundary), and never restore into `humans_db` from a test
environment. The local backend `test/setup-env.ts` guard also refuses any
database whose name does not contain `test`.

```bash
# 0. Use a test dump / test data only.
# 1. Verify the archive
gzip -t backup.sql.gz && sha256sum -c backup.sql.gz.sha256
# 2. Restore into a dedicated test database
mysql -e "CREATE DATABASE IF NOT EXISTS humans_test_restore"
gunzip -c backup.sql.gz | mysql humans_test_restore
# 3. Connectivity
mysql humans_test_restore -e "SELECT 1"
# 4. Prisma migration status (DATABASE_URL must point at humans_test_restore)
cd backend && DATABASE_URL="mysql://<user>:<pass>@127.0.0.1:3306/humans_test_restore" \
  npx prisma migrate status; cd ..
# 5. E2E against the restored test database
DATABASE_URL="mysql://<user>:<pass>@127.0.0.1:3306/humans_test_restore" \
  npm run test:e2e --prefix backend
# 6. Drop the drill database when done
mysql -e "DROP DATABASE humans_test_restore"
```

Note: the E2E suites delete rows from the database they run against — that is
why they may only target a disposable `*test*` database.

Checklist: backup exists and is non-zero → checksum/integrity verified → restore
into a test DB → connectivity OK → `prisma migrate status` up to date → E2E
green.

## 4. Production restore (incident)

> **This overwrites production data.** Only proceed with a verified dump, after
> the safety snapshot, and during announced maintenance. Never point these
> commands at a test database, and never restore a production dump into a test
> environment.

1. Announce maintenance; stop the backend (`docker compose stop backend`).
2. Take a safety snapshot of the current database if it is still reachable.
3. Restore the chosen dump into the production database.
4. `docker compose --profile tools run --rm migrate` (or `prisma migrate status`).
5. `docker compose start backend`; check `/api/v1/health`, admin health, login and Drive status.
6. Record the incident, the dump used and the data-loss window.

## 5. Migrations

```bash
# Pre-check
docker compose --profile tools run --rm migrate npx prisma migrate status
# Apply (after a backup)
docker compose --profile tools run --rm migrate
# Verify
docker compose --profile tools run --rm migrate npx prisma migrate status
```

Migrations are forward-only: there are no down scripts. Rollback means restoring
the pre-deploy dump or writing a new forward-fix migration.

## 6. Retention behavior

The backend purges permanently:

- recycle-bin documents after `DOCUMENT_RETENTION_DAYS` (default 30);
- soft-deleted accounts after `ACCOUNT_RETENTION_DAYS` (default 30).

A backup taken **after** a purge cannot recover purged rows. Keep pre-purge
backups if longer retention is required, and tune the retention variables
deliberately.

## 7. Google Drive recovery (separate from database restore)

The database stores only metadata (`document_files.external_file_id`); file
binaries live in the connected Google Drive account.

- A database restore **never** restores Drive files. It can at most restore
  metadata rows that point to Drive IDs.
- Deleted attachments are moved to the Drive trash; Google keeps trash items for
  a limited period (30 days by default) and an admin can restore them there.
  Recycle-bin document restore does not touch Drive.
- Retention purge trashes Drive files and then deletes metadata; after Drive
  trash expiry those files are unrecoverable.
- During an incident, do **not** disconnect the Drive account (`POST
  /storage/google/disconnect` deletes the stored connection), and keep
  `TOKEN_ENCRYPTION_KEY` unchanged or the stored tokens become unreadable.
- Coordinate the database restore point with the Drive state; document which
  files may be missing or orphaned afterwards and reconcile via
  `POST /storage/google/sync` (admin) to report drift.

## 8. Monitoring and logs

- Readiness: `GET /api/v1/health` (503 when MySQL is down).
- Diagnostics: `GET /api/v1/admin/health` (admin).
- Container logs: `docker compose logs -f backend`; logs never include secrets,
  but rotate them.
- Watch for `Retention purge did not finish within … during shutdown` on restarts.

## 9. Incident checklist

1. Confirm scope: DB down, Drive down, auth broken, or proxy/TLS.
2. Preserve evidence: logs, `docker compose ps`, dump snapshot.
3. Prefer forward fixes; restore only with a verified backup.
4. Verify after recovery: health, login, document read, attachment download.
5. Rotate any credential that may have leaked; update `.env` and restart.
