process.env.NODE_ENV = 'test';
// Allow an externally provided DATABASE_URL (e.g. local root password) to win;
// fall back to the default local test database URL otherwise.
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'mysql://root:@localhost:3306/humans_test';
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

