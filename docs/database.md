# Humans Database Architecture & Prisma Guide

**Phases 2–3: Database Architecture & Prisma Implementation**  
**Database Engine**: MySQL 8 / Compatible MariaDB (`utf8mb4_unicode_ci`)  
**ORM**: Prisma v5.22.0  
**Internal Timestamp Storage**: UTC (`DATETIME(3)`)  
**Default Display Timezone**: `Asia/Jakarta`

---

## 1. Entity Overview

| Model | Table Name | Purpose |
|---|---|---|
| `User` | `users` | Application accounts (`ADMIN`, `USER`) with hashed credentials and soft-delete status (`ACTIVE`, `DISABLED`, `DELETED`). |
| `Session` | `sessions` | Multi-session refresh-token records storing hashed tokens, token families for rotation/reuse detection, absolute family expiry, revocation reasons, and device metadata. |
| `Document` | `documents` | Structured letter/archive records (`INCOMING_LETTER`, `OUTGOING_LETTER`, `INTERNAL_LETTER`, `OTHER`, `REPORT`, `ADMINISTRATIVE_DATA`). |
| `DocumentFile` | `document_files` | File metadata pointing to external `GOOGLE_DRIVE` storage (`external_file_id`); never stores file binaries in MySQL. |
| `DocumentRevision` | `document_revisions` | Ordered revision snapshots (`revision_number`) linked to a `Document` and editing `User`. |
| `Disposition` | `dispositions` | Document notes (`NOTE`) and forwarding permissions (`FORWARD`) with status tracking (`PENDING`, `IN_PROGRESS`, `COMPLETED`) and revocation/expiration timestamps. |
| `OrganizationProfile` | `organization_profiles` | Supports one singleton `MAIN` profile (`main_profile_key = 'MAIN'`) and multiple `PERSONAL` profiles owned by individual users. |
| `DocumentTemplate` | `document_templates` | Reusable document templates supporting both system templates (`is_system_template = true`) and user-owned personal templates. |
| `Notification` | `notifications` | User-targeted alerts optionally linked to a `Document`, with read-status timestamp (`read_at`). |
| `ActivityLog` | `activity_logs` | Non-sensitive audit trail of actions (`metadata` strictly excludes passwords, JWTs, refresh tokens, OAuth secrets, and private document content). |
| `LoginHistory` | `login_histories` | Authentication event log (`LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`, `LOGOUT_ALL`, `TOKEN_REFRESH`, `PASSWORD_CHANGED`, `PASSWORD_RESET_REQUESTED`, `PASSWORD_RESET_COMPLETED`). `user_id` is nullable for failed attempts on unknown usernames. |
| `PasswordResetToken` | `password_reset_tokens` | Single-use, hashed admin-initiated reset tokens with expiry, `used_at`, target user, and issuing admin. |
| `SystemSetting` | `system_settings` | JSON key/value application settings, including the permanent `initial_admin_completed` bootstrap marker. |
| `ImportJob` | `import_jobs` | Asynchronous Excel import job tracking (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`) and result metadata. |
| `ExportJob` | `export_jobs` | Asynchronous Excel export job tracking (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`) and result metadata. |

---

## 2. Relationship Overview

- **User â†’ Documents (`OwnedDocuments`)**: `1:N` (`onDelete: Restrict`) â€” One user owns many documents.
- **Document â†’ DocumentFiles**: `1:N` (`onDelete: Restrict`) â€” One document has many attached file metadata records; `DocumentFile` also links to owner `User` (`OwnedDocumentFiles`, `onDelete: Restrict`).
- **Document â†’ DocumentRevisions**: `1:N` (`onDelete: Restrict`) â€” One document has many sequential revisions; each revision references editor `User` (`DocumentRevisionEditor`, `onDelete: Restrict`).
- **Document â†’ Dispositions**: `1:N` (`onDelete: Restrict`) â€” One document can have many dispositions.
- **User â†’ Dispositions**:
  - `SentDispositions` (`senderId`, `onDelete: Restrict`) â€” One user can send many dispositions.
  - `ReceivedDispositions` (`recipientId`, nullable, `onDelete: Restrict`) â€” One user can receive many dispositions.
- **User â†’ Sessions**: `1:N` (`onDelete: Cascade`) â€” One user can maintain multiple concurrent sessions/devices.
- **User â†’ Notifications (`UserNotifications`)**: `1:N` (`onDelete: Restrict`) â€” One user receives many notifications; optionally linked to `Document` (`onDelete: Restrict`).
- **User â†’ ActivityLogs (`UserActivityLogs`)**: `1:N` (`onDelete: SetNull`) â€” Preserves audit trail entries if an account is later purged.
- **User â†’ LoginHistories (`UserLoginHistories`)**: `1:N` (`onDelete: SetNull`) â€” Preserves authentication history and supports failed login logging when `userId` is unknown.
- **User â†’ OrganizationProfiles (`PersonalOrganizationProfiles`)**: `1:N` (`onDelete: Restrict`) â€” One user can have multiple personal profiles; `ownerId` is `NULL` for the singleton `MAIN` profile.
- **User â†’ DocumentTemplates (`UserDocumentTemplates`)**: `1:N` (`onDelete: Restrict`) â€” One user can own multiple personal templates; system templates use `is_system_template = true`.
- **User â†’ ImportJobs / ExportJobs (`UserImportJobs`, `UserExportJobs`)**: `1:N` (`onDelete: Restrict`) â€” Future batch import/export tracking per user.

---

## 3. Important Indexes

- **`users`**: `role`, `account_status`, `created_at`, `deleted_at`
- **`sessions`**: `user_id`, `token_family`, `expires_at`, `family_expires_at`, `revoked_at`, `created_at`
- **`documents`**: `owner_id`, `document_type`, `document_number`, `document_date`, `received_date`, `status`, `created_at`, `deleted_at`, plus composite `(owner_id, status, deleted_at)` for fast archive and recycle-bin filtering.
- **`document_files`**: `document_id`, `owner_id`, `external_file_id`, `upload_status`, `created_at`, `deleted_at`
- **`document_revisions`**: `document_id`, `editor_id`, `created_at`
- **`dispositions`**: `document_id`, `sender_id`, `recipient_id`, `disposition_type`, `status`, `created_at`, plus composite `(document_id, recipient_id, revoked_at)` for recipient access checks.
- **`organization_profiles`**: `owner_id`, `profile_type`, `created_at`
- **`document_templates`**: `owner_id`, `is_system_template`, `created_at`
- **`notifications`**: `recipient_id`, `related_document_id`, `notification_type`, `read_at`, `created_at`, plus composite `(recipient_id, read_at)` for unread notification counts.
- **`activity_logs`**: `actor_id`, `action`, `(entity_type, entity_id)`, `created_at`
- **`login_histories`**: `user_id`, `event_type`, `(attempted_username, created_at)`, `created_at`
- **`password_reset_tokens`**: `user_id`, `expires_at`, `used_at`
- **`import_jobs` / `export_jobs`**: `owner_id`, `status`, `created_at`

---

## 4. Unique Constraints

| Table | Constraint | Purpose |
|---|---|---|
| `users` | `UNIQUE(username)` | Guarantees globally unique account usernames. |
| `sessions` | `UNIQUE(token_hash)` | Prevents duplicate hashed refresh tokens across sessions. |
| `password_reset_tokens` | `UNIQUE(token_hash)` | Prevents duplicate reset-token hashes. |
| `system_settings` | `PRIMARY KEY(key)` | Guarantees one durable value per setting. |
| `document_revisions` | `UNIQUE(document_id, revision_number)` | Guarantees monotonic, collision-free revision numbering per document. |
| `organization_profiles` | `UNIQUE(main_profile_key)` | Enforces at most one `MAIN` organization profile (`'MAIN'`), while allowing unlimited `PERSONAL` profiles (`NULL`). |

---

## 5. Migration Commands

Ensure `backend/.env` has a valid `DATABASE_URL` pointing to your MySQL database before running commands.

### Validate Schema & Generate Prisma Client
```bash
npm run prisma:validate --prefix backend
npm run prisma:generate --prefix backend
```

### Create & Apply Development Migrations
```bash
npm run prisma:migrate:dev --prefix backend -- --name <migration_name>
```

### Apply Existing Migrations (Staging / Production)
Never run `migrate dev` or `migrate reset` in production. Use `migrate deploy`:
```bash
npm run prisma:migrate:deploy --prefix backend
```

### Safely Reset a Development Database
Only in local development (`NODE_ENV=development`), to wipe and re-apply all migrations cleanly:
```bash
npx --prefix backend prisma migrate reset
```
> **Warning**: `prisma migrate reset` drops and recreates the configured database, destroying all local data. Never point `DATABASE_URL` to production when running reset commands.

---

## 6. Seed Instructions

An optional, idempotent development seed script is provided at `backend/prisma/seed.ts`.
It refuses to run when `NODE_ENV=production`, never creates an insecure default Admin account, and does not seed real documents.

### Run Development Seed
```bash
npm run prisma:seed --prefix backend
```
Creates:
- `dev_user_01` (`USER` role, `ACTIVE` status, Argon2id hash; set `DEV_SEED_PASSWORD` to choose the password)
- One `MAIN` `OrganizationProfile` placeholder
- One `PERSONAL` `OrganizationProfile` for `dev_user_01`
- One system `DocumentTemplate` placeholder

### Remove Development Seed Data
```bash
npm run prisma:seed:cleanup --prefix backend
```

---

## 7. Retention & Security Design Notes

1. **No Destructive Cascade Deletions on Domain Records**: Foreign keys on `Document`, `DocumentFile`, `DocumentRevision`, `Disposition`, `OrganizationProfile`, `DocumentTemplate`, `Notification`, `ImportJob`, and `ExportJob` use `ON DELETE RESTRICT`. Removing a `User` or `Document` row is blocked at the database level unless explicitly purged by an approved retention job.
2. **30-Day Soft Delete Support**: `User`, `Document`, and `DocumentFile` carry `deleted_at` timestamps and status enums (`DELETED`), allowing disabled or deleted accounts and recycled documents to enter the 30-day retention workflow without immediate data loss.
3. **Audit Trail Preservation**: `ActivityLog` and `LoginHistory` use `ON DELETE SET NULL` on actor/user foreign keys so security and activity records remain intact even if a user record is later purged.
4. **No Plaintext Secrets or File Binaries**:
   - `users.password_hash` stores hashed passwords only.
   - `sessions.token_hash` stores hashed refresh tokens only.
   - `document_files` stores metadata and `external_file_id` (`GOOGLE_DRIVE`) only â€” no binary `BLOB` columns exist.
   - `activity_logs.metadata` is strictly reserved for non-sensitive operational details.
5. **Timezone Discipline**: Prisma persists all `DateTime` columns in UTC. Application presentation layers format timestamps into `Asia/Jakarta` (`configuration.ts` `appTimezone`).


---

## 8. Phase 3 Authentication Extensions

### Session Fields
- `family_expires_at`: absolute expiry for the entire refresh-token family. Existing sessions were safely backfilled from `expires_at` during migration `20261202040756_phase3_auth`.
- `revoked_reason`: short operational reason such as `LOGOUT`, `LOGOUT_ALL`, `PASSWORD_CHANGED`, `REUSE_DETECTED`, `EXPIRED`, `ACCOUNT_DISABLED`, or `ACCOUNT_DELETED`.

### Password Reset Tokens
- `token_hash` is unique and stores only the SHA-256 hash of the one-time token.
- `expires_at` defaults to 60 minutes from issuance; `used_at` prevents replay.
- `user_id` cascades on user deletion; `created_by_id` is set to `NULL` if the issuing admin is deleted.
- Indexed by `user_id`, `expires_at`, and `used_at`.

### System Settings
- `system_settings.key` is the primary key; `value` is MySQL `JSON`.
- `initial_admin_completed` records the completion timestamp and the created admin ID. Its presence permanently disables public initial-admin bootstrap.

### Seed & Hashing
- The development seed now hashes `dev_user_01` with Argon2id, matching the Phase 3 login path.
- Set `DEV_SEED_PASSWORD` to update the development user’s password on each seed run; omitted values leave the existing hash untouched.
