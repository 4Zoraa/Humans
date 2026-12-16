process.env.NODE_ENV = 'test';
// Allow an externally provided DATABASE_URL (e.g. local root password) to win;
// fall back to the default local test database URL otherwise.
//
// SAFETY GUARD: e2e suites reset (deleteMany) every table before each test.
// Refuse to run unless the target database name clearly belongs to tests, so
// an ambient production DATABASE_URL can never be wiped by accident.
function assertTestDatabaseUrl(rawUrl: string): void {
  let databaseName: string;
  try {
    databaseName = decodeURIComponent(new URL(rawUrl).pathname.replace(/^\//, ''));
  } catch {
    databaseName = '';
  }
  const segments = databaseName.toLowerCase().split(/[^a-z0-9]+/);
  if (!segments.includes('test')) {
    throw new Error(
      `Refusing to run e2e tests against database "${databaseName || '(unparseable)'}" ` +
        'via DATABASE_URL. E2E suites delete all rows; point DATABASE_URL at a ' +
        'dedicated test database (e.g. humans_test) or unset it to use the default.',
    );
  }
}

process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'mysql://root:@localhost:3306/humans_test';
assertTestDatabaseUrl(process.env.DATABASE_URL);
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_that_is_at_least_32_bytes_long';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_that_is_at_least_32_bytes_long';
process.env.JWT_ACCESS_TTL = '15m';
process.env.JWT_REFRESH_TTL = '1d';
process.env.JWT_REFRESH_REMEMBER_TTL = '30d';
process.env.INITIAL_ADMIN_SETUP_SECRET = 'test_initial_admin_setup_secret_32_bytes';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAME_SITE = 'lax';
process.env.LOGIN_THROTTLE_LIMIT = '5';
process.env.LOGIN_THROTTLE_TTL_MS = '60000';
process.env.THROTTLE_LIMIT = '10000';
process.env.THROTTLE_TTL_MS = '60000';
process.env.THROTTLE_AUTH_REGISTER_LIMIT = '10000';
process.env.THROTTLE_AUTH_LOGIN_LIMIT = '10000';
process.env.THROTTLE_AUTH_REFRESH_LIMIT = '10000';
process.env.THROTTLE_AUTH_RESET_LIMIT = '10000';
process.env.THROTTLE_AUTH_INITIAL_ADMIN_LIMIT =
  process.env.THROTTLE_AUTH_INITIAL_ADMIN_LIMIT || '10000';
process.env.THROTTLE_AUTH_INITIAL_ADMIN_TTL_MS =
  process.env.THROTTLE_AUTH_INITIAL_ADMIN_TTL_MS || '60000';
process.env.THROTTLE_UPLOAD_LIMIT = process.env.THROTTLE_UPLOAD_LIMIT || '10000';
process.env.THROTTLE_UPLOAD_TTL_MS = process.env.THROTTLE_UPLOAD_TTL_MS || '60000';
// Google Drive phase: fake credentials for the mocked Drive client + a tiny
// upload cap so oversize tests do not need multi-megabyte payloads.
process.env.GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID || 'test_google_client_id';
process.env.GOOGLE_CLIENT_SECRET =
  process.env.GOOGLE_CLIENT_SECRET || 'test_google_client_secret';
process.env.GOOGLE_REDIRECT_URI =
  process.env.GOOGLE_REDIRECT_URI ||
  'http://localhost:3000/api/v1/storage/google/callback';
process.env.TOKEN_ENCRYPTION_KEY =
  process.env.TOKEN_ENCRYPTION_KEY || 'test_token_encryption_key_32_bytes_long';
process.env.DRIVE_MAX_UPLOAD_BYTES = process.env.DRIVE_MAX_UPLOAD_BYTES || '1024';
// Phase 11: keep the retention scheduler out of the test run; suites invoke
// the purge explicitly so timing is deterministic.
process.env.RETENTION_SCHEDULER_ENABLED = 'false';
process.env.DOCUMENT_RETENTION_DAYS = process.env.DOCUMENT_RETENTION_DAYS || '30';
process.env.ACCOUNT_RETENTION_DAYS = process.env.ACCOUNT_RETENTION_DAYS || '30';

