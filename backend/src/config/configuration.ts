import {
  DEFAULT_ALLOWED_EXTENSIONS,
  DEFAULT_ALLOWED_MIME_TYPES,
} from '../documents/upload-validator';
import { parseBooleanFlag, resolveNodeEnv } from './env.validation';

export interface AppConfig {
  port: number;
  frontendUrl: string;
  nodeEnv: string;
  appTimezone: string;
  trustProxy: boolean;
  database: {
    url: string | undefined;
  };
  http: {
    jsonBodyLimit: string;
  };
  jwt: {
    accessSecret: string | undefined;
    refreshSecret: string | undefined;
    accessTtl: string;
    refreshTtl: string;
    refreshRememberTtl: string;
    issuer: string;
    audience: string;
  };
  auth: {
    initialAdminSetupSecret: string | undefined;
  };
  cookie: {
    secure: boolean;
    sameSite: 'lax' | 'strict' | 'none';
    domain: string | undefined;
    csrfName: string;
    refreshName: string;
  };
  throttle: {
    ttlMs: number;
    limit: number;
    loginTtlMs: number;
    loginLimit: number;
    loginMaxBuckets: number;
  };
  google: {
    clientId: string | undefined;
    clientSecret: string | undefined;
    redirectUri: string | undefined;
  };
  drive: {
    maxUploadBytes: number;
  };
  uploads: {
    allowedExtensions: string[];
    allowedMimeTypes: string[];
  };
  retention: {
    schedulerEnabled: boolean;
    intervalMs: number;
    shutdownTimeoutMs: number;
    documentRetentionDays: number;
    accountRetentionDays: number;
  };
  security: {
    tokenEncryptionKey: string | undefined;
  };
}

const toInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toBool = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
};

const toSameSite = (value: string | undefined): 'lax' | 'strict' | 'none' => {
  if (value === 'strict' || value === 'none' || value === 'lax') return value;
  return 'lax';
};

const toList = (value: string | undefined, fallback: readonly string[]): string[] => {
  if (value === undefined) return [...fallback];
  const items = value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : [...fallback];
};

export const DEFAULT_JSON_BODY_LIMIT = '2mb';
const BODY_LIMIT_PATTERN = /^\d+(?:b|kb|mb|gb)?$/i;

/**
 * Transport limit for JSON/form bodies (Express `bytes` syntax), kept distinct
 * from DTO/database storage limits. Invalid values fall back to the default
 * rather than making the server fail to boot.
 */
export function normalizeBodyLimit(
  value: string | undefined,
  fallback: string = DEFAULT_JSON_BODY_LIMIT,
): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed || !BODY_LIMIT_PATTERN.test(trimmed)) return fallback;
  return trimmed.toLowerCase();
}

export default (): AppConfig => {
  const nodeEnv = resolveNodeEnv(process.env.NODE_ENV);
  return {
    port: toInt(process.env.BACKEND_PORT, 3000),
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
    nodeEnv,
    appTimezone: process.env.APP_TIMEZONE || 'Asia/Jakarta',
    trustProxy: parseBooleanFlag(process.env.TRUST_PROXY) ?? false,
    database: {
      url: process.env.DATABASE_URL,
    },
    http: {
      jsonBodyLimit: normalizeBodyLimit(process.env.JSON_BODY_LIMIT),
    },
    jwt: {
      accessSecret: process.env.JWT_ACCESS_SECRET,
      refreshSecret: process.env.JWT_REFRESH_SECRET,
      accessTtl: process.env.JWT_ACCESS_TTL || '15m',
      refreshTtl: process.env.JWT_REFRESH_TTL || '1d',
      refreshRememberTtl: process.env.JWT_REFRESH_REMEMBER_TTL || '30d',
      issuer: process.env.JWT_ISSUER || 'humans-api',
      audience: process.env.JWT_AUDIENCE || 'humans-web',
    },
    auth: {
      initialAdminSetupSecret: process.env.INITIAL_ADMIN_SETUP_SECRET,
    },
    cookie: {
      secure: parseBooleanFlag(process.env.COOKIE_SECURE) ?? (nodeEnv === 'production'),
      sameSite: toSameSite(process.env.COOKIE_SAME_SITE),
      domain: process.env.COOKIE_DOMAIN || undefined,
      csrfName: process.env.CSRF_COOKIE_NAME || 'humans_csrf',
      refreshName: process.env.REFRESH_COOKIE_NAME || 'humans_refresh_token',
    },
    throttle: {
      ttlMs: toInt(process.env.THROTTLE_TTL_MS, 60_000),
      limit: toInt(process.env.THROTTLE_LIMIT, 100),
      loginTtlMs: toInt(process.env.LOGIN_THROTTLE_TTL_MS, 60_000),
      loginLimit: toInt(process.env.LOGIN_THROTTLE_LIMIT, 5),
      loginMaxBuckets: toInt(process.env.LOGIN_THROTTLE_MAX_BUCKETS, 10_000),
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      redirectUri:
        process.env.GOOGLE_REDIRECT_URI ||
        'http://localhost:3000/api/v1/storage/google/callback',
    },
    drive: {
      maxUploadBytes: toInt(process.env.DRIVE_MAX_UPLOAD_BYTES, 26_214_400),
    },
    uploads: {
      allowedExtensions: toList(
        process.env.UPLOAD_ALLOWED_EXTENSIONS,
        DEFAULT_ALLOWED_EXTENSIONS,
      ),
      allowedMimeTypes: toList(
        process.env.UPLOAD_ALLOWED_MIME_TYPES,
        DEFAULT_ALLOWED_MIME_TYPES,
      ),
    },
    retention: {
      schedulerEnabled: toBool(process.env.RETENTION_SCHEDULER_ENABLED, true),
      intervalMs: toInt(process.env.RETENTION_INTERVAL_MS, 21_600_000),
      shutdownTimeoutMs: toInt(process.env.RETENTION_SHUTDOWN_TIMEOUT_MS, 10_000),
      documentRetentionDays: toInt(process.env.DOCUMENT_RETENTION_DAYS, 30),
      accountRetentionDays: toInt(process.env.ACCOUNT_RETENTION_DAYS, 30),
    },
    security: {
      tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY,
    },
  };
};
