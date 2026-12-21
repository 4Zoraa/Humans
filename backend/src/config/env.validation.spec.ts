import { Logger } from '@nestjs/common';
import {
  parseBooleanFlag,
  resolveNodeEnv,
  resolveTrustProxy,
  SUPPORTED_NODE_ENVS,
  validateEnvironment,
} from './env.validation';

const productionEnv: Record<string, unknown> = {
  NODE_ENV: 'production',
  DATABASE_URL: 'mysql://app_user:db-password-value@db:3306/humans',
  FRONTEND_URL: 'https://letters.example.com',
  COOKIE_SECURE: 'true',
  JWT_ACCESS_SECRET: 'access-secret-value-0123456789abcdef',
  JWT_REFRESH_SECRET: 'refresh-secret-value-0123456789abcdef',
  INITIAL_ADMIN_SETUP_SECRET: 'initial-admin-secret-0123456789abcdef',
  TOKEN_ENCRYPTION_KEY: 'token-encryption-key-0123456789abcdef',
  GOOGLE_CLIENT_ID: 'google-client-id-0123456789abcdef',
  GOOGLE_CLIENT_SECRET: 'google-client-secret-0123456789abcdef',
};

const SECRET_KEYS = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'INITIAL_ADMIN_SETUP_SECRET',
  'TOKEN_ENCRYPTION_KEY',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
];

function without(key: string): Record<string, unknown> {
  const env = { ...productionEnv };
  delete env[key];
  return env;
}

describe('resolveNodeEnv', () => {
  it.each(SUPPORTED_NODE_ENVS)('accepts the supported environment %s', (env) => {
    expect(resolveNodeEnv(env)).toBe(env);
  });

  it('normalizes case and surrounding whitespace', () => {
    expect(resolveNodeEnv(' Production ')).toBe('production');
    expect(resolveNodeEnv('TEST')).toBe('test');
    expect(resolveNodeEnv('  Development')).toBe('development');
  });

  it.each(['prod', 'staging', 'banana'])('rejects the unsupported value "%s"', (value) => {
    expect(() => resolveNodeEnv(value)).toThrow(/Invalid NODE_ENV/);
  });

  it('rejects empty and whitespace-only values instead of defaulting to development', () => {
    expect(() => resolveNodeEnv('')).toThrow(/Invalid NODE_ENV/);
    expect(() => resolveNodeEnv('   ')).toThrow(/Invalid NODE_ENV/);
  });

  it('defaults a missing value to development', () => {
    expect(resolveNodeEnv(undefined)).toBe('development');
  });
});

describe('parseBooleanFlag', () => {
  it.each(['1', 'true', 'yes', 'on', ' TRUE ', 'Yes'])('parses %p as true', (value) => {
    expect(parseBooleanFlag(value)).toBe(true);
  });

  it.each(['0', 'false', 'no', 'off', ' FALSE ', 'No'])('parses %p as false', (value) => {
    expect(parseBooleanFlag(value)).toBe(false);
  });

  it.each([undefined, '', '   ', 'ture', 'flase', '2'])(
    'returns undefined for unset or unrecognized value %p',
    (value) => {
      expect(parseBooleanFlag(value)).toBeUndefined();
    },
  );
});

describe('resolveTrustProxy', () => {
  it.each(['1', 'true', 'yes', 'on', ' TRUE ', 'Yes'])('parses %p as true', (value) => {
    expect(resolveTrustProxy(value)).toBe(true);
  });

  it.each(['0', 'false', 'no', 'off', ' FALSE ', 'No'])('parses %p as false', (value) => {
    expect(resolveTrustProxy(value)).toBe(false);
  });

  it('defaults an unset value to false', () => {
    expect(resolveTrustProxy(undefined)).toBe(false);
  });

  it.each(['', '   ', 'ture', '2'])('rejects the invalid value %p', (value) => {
    expect(() => resolveTrustProxy(value)).toThrow(/Invalid TRUST_PROXY/);
  });
});

describe('validateEnvironment', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it('returns the normalized NODE_ENV to consumers', () => {
    const result = validateEnvironment({ ...productionEnv, NODE_ENV: ' Production ' });
    expect(result.NODE_ENV).toBe('production');
  });

  it('normalizes process.env.NODE_ENV for direct consumers', () => {
    process.env.NODE_ENV = ' Production ';
    const result = validateEnvironment({ ...productionEnv, NODE_ENV: ' Production ' });
    expect(result.NODE_ENV).toBe('production');
    expect(process.env.NODE_ENV).toBe('production');
  });

  it('normalizes mixed-case test values into process.env.NODE_ENV', () => {
    process.env.NODE_ENV = ' Test ';
    const result = validateEnvironment({ NODE_ENV: ' Test ' });
    expect(result.NODE_ENV).toBe('test');
    expect(process.env.NODE_ENV).toBe('test');
  });

  it('warns and defaults to development when NODE_ENV is missing', () => {
    delete process.env.NODE_ENV;
    const result = validateEnvironment({});
    expect(result.NODE_ENV).toBe('development');
    expect(process.env.NODE_ENV).toBe('development');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('NODE_ENV is not set'));
  });

  it('rejects invalid values without silently falling back', () => {
    process.env.NODE_ENV = 'test';
    expect(() => validateEnvironment({ NODE_ENV: 'staging' })).toThrow(/Invalid NODE_ENV/);
    expect(process.env.NODE_ENV).toBe('test');
  });

  it('does not warn when NODE_ENV is explicitly set', () => {
    const result = validateEnvironment({ NODE_ENV: 'test' });
    expect(result.NODE_ENV).toBe('test');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('rejects unknown values and never falls back to development', () => {
    expect(() => validateEnvironment({ NODE_ENV: 'prod' })).toThrow(/Invalid NODE_ENV/);
    expect(() => validateEnvironment({ NODE_ENV: 'staging' })).toThrow(/Invalid NODE_ENV/);
  });

  it('rejects empty values', () => {
    expect(() => validateEnvironment({ NODE_ENV: '' })).toThrow(/Invalid NODE_ENV/);
  });

  it('does not require production secrets outside production', () => {
    expect(validateEnvironment({ NODE_ENV: 'development' }).NODE_ENV).toBe('development');
    expect(validateEnvironment({ NODE_ENV: 'test' }).NODE_ENV).toBe('test');
  });

  it('rejects a missing production DATABASE_URL', () => {
    expect(() => validateEnvironment(without('DATABASE_URL'))).toThrow(
      'DATABASE_URL is not configured for production',
    );
  });

  it('rejects a placeholder production DATABASE_URL', () => {
    expect(() =>
      validateEnvironment({
        ...productionEnv,
        DATABASE_URL: 'mysql://humans_user:humans_password@db:3306/humans',
      }),
    ).toThrow('DATABASE_URL is not configured for production');
  });

  it('rejects a missing production FRONTEND_URL', () => {
    expect(() => validateEnvironment(without('FRONTEND_URL'))).toThrow(
      'FRONTEND_URL must be explicitly configured for production',
    );
  });

  it.each(['false', 'FALSE', '0', 'no', 'off', ' false '])(
    'rejects disabled COOKIE_SECURE value %p in production',
    (value) => {
      expect(() => validateEnvironment({ ...productionEnv, COOKIE_SECURE: value })).toThrow(
        'COOKIE_SECURE must not be disabled in production',
      );
    },
  );

  it.each(['', '   ', 'ture', 'flase', '2'])(
    'rejects unrecognized COOKIE_SECURE value %p in production',
    (value) => {
      expect(() => validateEnvironment({ ...productionEnv, COOKIE_SECURE: value })).toThrow(
        'COOKIE_SECURE must be a recognized boolean value in production',
      );
    },
  );

  it.each(['true', 'TRUE', ' true ', '1', 'yes', 'on'])(
    'accepts recognized COOKIE_SECURE value %p in production',
    (value) => {
      expect(() => validateEnvironment({ ...productionEnv, COOKIE_SECURE: value })).not.toThrow();
    },
  );

  it('allows COOKIE_SECURE to be unset in production', () => {
    expect(() => validateEnvironment(without('COOKIE_SECURE'))).not.toThrow();
  });

  it.each(['true', 'false', '1', '0', 'yes', 'no', 'on', 'off', ' true '])(
    'accepts recognized TRUST_PROXY value %p',
    (value) => {
      expect(() =>
        validateEnvironment({ NODE_ENV: 'test', TRUST_PROXY: value }),
      ).not.toThrow();
    },
  );

  it.each(['', '   ', 'ture', '2'])('rejects invalid TRUST_PROXY value %p', (value) => {
    expect(() => validateEnvironment({ NODE_ENV: 'test', TRUST_PROXY: value })).toThrow(
      /Invalid TRUST_PROXY/,
    );
  });

  it('rejects a non-string TRUST_PROXY', () => {
    expect(() => validateEnvironment({ NODE_ENV: 'test', TRUST_PROXY: true })).toThrow(
      /Invalid TRUST_PROXY/,
    );
  });

  it('allows TRUST_PROXY to be unset', () => {
    expect(() => validateEnvironment({ NODE_ENV: 'test' })).not.toThrow();
  });

  it.each(SECRET_KEYS)('rejects a missing production %s', (key) => {
    expect(() => validateEnvironment(without(key))).toThrow(
      `Insecure ${key} configuration for production`,
    );
  });

  it.each(SECRET_KEYS)('rejects a short production %s', (key) => {
    expect(() => validateEnvironment({ ...productionEnv, [key]: 'too-short' })).toThrow(
      `Insecure ${key} configuration for production`,
    );
  });

  it.each(SECRET_KEYS)('rejects a placeholder production %s', (key) => {
    expect(() =>
      validateEnvironment({ ...productionEnv, [key]: 'replace-with-a-real-secret-value-123' }),
    ).toThrow(`Insecure ${key} configuration for production`);
  });

  it('keeps error messages free of secret values', () => {
    let message = '';
    try {
      validateEnvironment({ ...without('JWT_ACCESS_SECRET'), JWT_REFRESH_SECRET: 'short-refresh' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('Insecure JWT_ACCESS_SECRET');
    expect(message).not.toContain('short-refresh');
    expect(message).not.toContain(productionEnv.JWT_REFRESH_SECRET as string);
    expect(message).not.toContain('db-password-value');
  });
});
