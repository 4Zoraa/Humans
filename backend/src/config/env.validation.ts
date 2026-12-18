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

function readString(env: Record<string, unknown>, key: string): string | undefined {
  const value = env[key];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Production assertions relocated from `main.ts` so they run during
 * ConfigModule initialization, before Nest instantiates providers such as
 * PrismaService. Checks and messages are unchanged.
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
  const cookieSecure = String(env.COOKIE_SECURE ?? '').trim().toLowerCase();
  if (['false', '0', 'no', 'off'].includes(cookieSecure)) {
    throw new Error('COOKIE_SECURE must not be disabled in production');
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
  if (nodeEnv === 'production') {
    assertProductionSecrets(env);
  }

  // Only after validation succeeded, so invalid values leave process.env intact.
  process.env.NODE_ENV = nodeEnv;

  return { ...env, NODE_ENV: nodeEnv };
}
