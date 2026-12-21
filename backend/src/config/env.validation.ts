import { Logger } from '@nestjs/common';

export const SUPPORTED_NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof SUPPORTED_NODE_ENVS)[number];

const SUPPORTED_LIST = SUPPORTED_NODE_ENVS.join(', ');

function isSupportedNodeEnv(value: string): value is NodeEnv {
  return (SUPPORTED_NODE_ENVS as readonly string[]).includes(value);
}

/**
 * Normalizes a raw NODE_ENV value (trim + lowercase).
 *
 * - A missing value resolves to `development`; the startup validation logs a
 *   warning in that case.
 * - Empty or unsupported values throw: an invalid environment must never be
 *   silently treated as development.
 */
export function resolveNodeEnv(raw: string | undefined): NodeEnv {
  if (raw === undefined) return 'development';
  const normalized = raw.trim().toLowerCase();
  if (!normalized || !isSupportedNodeEnv(normalized)) {
    throw new Error(`Invalid NODE_ENV. Supported values: ${SUPPORTED_LIST}.`);
  }
  return normalized;
}

const TRUE_BOOLEAN_FLAGS = ['1', 'true', 'yes', 'on'] as const;
const FALSE_BOOLEAN_FLAGS = ['0', 'false', 'no', 'off'] as const;

/**
 * Parses a boolean-like environment flag (trimmed, case-insensitive).
 *
 * Returns `undefined` for unset or unrecognized values so callers can decide
 * whether to fall back to a default or fail closed.
 */
export function parseBooleanFlag(raw: string | undefined): boolean | undefined {
  if (raw === undefined) return undefined;
  const normalized = raw.trim().toLowerCase();
  if ((TRUE_BOOLEAN_FLAGS as readonly string[]).includes(normalized)) return true;
  if ((FALSE_BOOLEAN_FLAGS as readonly string[]).includes(normalized)) return false;
  return undefined;
}

const BOOLEAN_FLAGS_LIST = [...TRUE_BOOLEAN_FLAGS, ...FALSE_BOOLEAN_FLAGS].join(', ');

/**
 * Resolves TRUST_PROXY to a boolean.
 *
 * Unset means "do not trust forwarded headers" (the safe local default).
 * Empty, whitespace-only or unrecognized values throw instead of silently
 * disabling proxy trust, because that would collapse every client into the
 * proxy's IP for throttling and login lockout.
 */
export function resolveTrustProxy(raw: string | undefined): boolean {
  if (raw === undefined) return false;
  const parsed = parseBooleanFlag(raw);
  if (parsed === undefined) {
    throw new Error(`Invalid TRUST_PROXY. Supported values: ${BOOLEAN_FLAGS_LIST}.`);
  }
  return parsed;
}

function readString(env: Record<string, unknown>, key: string): string | undefined {
  const value = env[key];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Production assertions relocated from `main.ts` so they run during
 * ConfigModule initialization, before Nest instantiates providers such as
 * PrismaService. Error messages name the variable but never its value.
 */
function assertProductionSecrets(env: Record<string, unknown>): void {
  const databaseUrl = readString(env, 'DATABASE_URL');
  if (
    !databaseUrl ||
    databaseUrl.includes('humans_user:humans_password') ||
    databaseUrl.includes('replace-with')
  ) {
    throw new Error('DATABASE_URL is not configured for production');
  }
  if (!env.FRONTEND_URL) {
    throw new Error('FRONTEND_URL must be explicitly configured for production');
  }
  const rawCookieSecure = env.COOKIE_SECURE;
  const cookieSecure =
    rawCookieSecure === undefined ? undefined : parseBooleanFlag(String(rawCookieSecure));
  if (cookieSecure === false) {
    throw new Error('COOKIE_SECURE must not be disabled in production');
  }
  if (rawCookieSecure !== undefined && cookieSecure === undefined) {
    throw new Error('COOKIE_SECURE must be a recognized boolean value in production');
  }

  const checks: Array<[string, string | undefined]> = [
    ['JWT_ACCESS_SECRET', readString(env, 'JWT_ACCESS_SECRET')],
    ['JWT_REFRESH_SECRET', readString(env, 'JWT_REFRESH_SECRET')],
    ['INITIAL_ADMIN_SETUP_SECRET', readString(env, 'INITIAL_ADMIN_SETUP_SECRET')],
    ['TOKEN_ENCRYPTION_KEY', readString(env, 'TOKEN_ENCRYPTION_KEY')],
    ['GOOGLE_CLIENT_ID', readString(env, 'GOOGLE_CLIENT_ID')],
    ['GOOGLE_CLIENT_SECRET', readString(env, 'GOOGLE_CLIENT_SECRET')],
  ];
  for (const [name, value] of checks) {
    if (!value || value.length < 32 || value.toLowerCase().includes('replace-with')) {
      throw new Error(`Insecure ${name} configuration for production`);
    }
  }
}

/**
 * ConfigModule `validate` hook. Runs after env files are loaded and before
 * `load` factories or providers are initialized.
 *
 * The canonical value is written back to `process.env` because ConfigModule
 * only copies values into `process.env` for keys that are absent: an explicit
 * non-canonical value such as ` Production ` would otherwise reach direct
 * `process.env.NODE_ENV` consumers unchanged.
 */
export function validateEnvironment(env: Record<string, unknown>): Record<string, unknown> {
  const rawNodeEnv = env.NODE_ENV;
  if (rawNodeEnv !== undefined && typeof rawNodeEnv !== 'string') {
    throw new Error(`Invalid NODE_ENV. Supported values: ${SUPPORTED_LIST}.`);
  }
  if (rawNodeEnv === undefined) {
    new Logger('Config').warn(
      'NODE_ENV is not set; defaulting to development. Set NODE_ENV=production for production deployments.',
    );
  }

  const nodeEnv = resolveNodeEnv(typeof rawNodeEnv === 'string' ? rawNodeEnv : undefined);

  const rawTrustProxy = env.TRUST_PROXY;
  if (rawTrustProxy !== undefined) {
    if (typeof rawTrustProxy !== 'string') {
      throw new Error(`Invalid TRUST_PROXY. Supported values: ${BOOLEAN_FLAGS_LIST}.`);
    }
    resolveTrustProxy(rawTrustProxy);
  }

  if (nodeEnv === 'production') {
    assertProductionSecrets(env);
  }

  // Only after validation succeeded, so invalid values leave process.env intact.
  process.env.NODE_ENV = nodeEnv;

  return { ...env, NODE_ENV: nodeEnv };
}
