import configuration, { DEFAULT_JSON_BODY_LIMIT, normalizeBodyLimit } from './configuration';

describe('configuration: JSON body limit', () => {
  const original = process.env.JSON_BODY_LIMIT;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.JSON_BODY_LIMIT;
    } else {
      process.env.JSON_BODY_LIMIT = original;
    }
  });

  it('defaults to 2 MB when unset', () => {
    delete process.env.JSON_BODY_LIMIT;
    expect(configuration().http.jsonBodyLimit).toBe(DEFAULT_JSON_BODY_LIMIT);
    expect(DEFAULT_JSON_BODY_LIMIT).toBe('2mb');
  });

  it('reads a configured size from the environment', () => {
    process.env.JSON_BODY_LIMIT = '512kb';
    expect(configuration().http.jsonBodyLimit).toBe('512kb');
  });

  it('accepts raw byte counts and normalizes case', () => {
    expect(normalizeBodyLimit('1048576')).toBe('1048576');
    expect(normalizeBodyLimit('2MB')).toBe('2mb');
    expect(normalizeBodyLimit(' 3Mb ')).toBe('3mb');
  });

  it('falls back to the default for empty or invalid values', () => {
    expect(normalizeBodyLimit(undefined)).toBe('2mb');
    expect(normalizeBodyLimit('')).toBe('2mb');
    expect(normalizeBodyLimit('banana')).toBe('2mb');
    expect(normalizeBodyLimit('-5mb')).toBe('2mb');
  });
});

describe('configuration: cookie secure flag', () => {
  const ENV_KEYS = ['NODE_ENV', 'COOKIE_SECURE'] as const;
  const original: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) original[key] = process.env[key];

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (original[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original[key];
      }
    }
  });

  it('defaults to secure in production when COOKIE_SECURE is unset', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.COOKIE_SECURE;
    expect(configuration().cookie.secure).toBe(true);
  });

  it('defaults to insecure outside production when COOKIE_SECURE is unset', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.COOKIE_SECURE;
    expect(configuration().cookie.secure).toBe(false);
  });

  it.each(['true', 'TRUE', ' true ', '1', 'yes', 'on'])(
    'parses recognized true value %p',
    (value) => {
      process.env.NODE_ENV = 'development';
      process.env.COOKIE_SECURE = value;
      expect(configuration().cookie.secure).toBe(true);
    },
  );

  it.each(['false', 'FALSE', '0', 'no', 'off'])('parses recognized false value %p', (value) => {
    process.env.NODE_ENV = 'development';
    process.env.COOKIE_SECURE = value;
    expect(configuration().cookie.secure).toBe(false);
  });

  it.each(['', '   ', 'ture', 'flase', '2'])(
    'falls back to the production default for unrecognized value %p',
    (value) => {
      process.env.NODE_ENV = 'production';
      process.env.COOKIE_SECURE = value;
      expect(configuration().cookie.secure).toBe(true);
    },
  );

  it.each(['', '   ', 'ture', 'flase', '2'])(
    'falls back to the non-production default for unrecognized value %p',
    (value) => {
      process.env.NODE_ENV = 'development';
      process.env.COOKIE_SECURE = value;
      expect(configuration().cookie.secure).toBe(false);
    },
  );
});

describe('configuration: boolean flag parsing', () => {
  const ENV_KEYS = ['TRUST_PROXY', 'RETENTION_SCHEDULER_ENABLED'] as const;
  const original: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) original[key] = process.env[key];

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (original[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original[key];
      }
    }
  });

  it('TRUST_PROXY uses the strict trimmed parser and defaults to false', () => {
    process.env.TRUST_PROXY = ' true ';
    expect(configuration().trustProxy).toBe(true);
    process.env.TRUST_PROXY = 'YES';
    expect(configuration().trustProxy).toBe(true);
    process.env.TRUST_PROXY = 'off';
    expect(configuration().trustProxy).toBe(false);
    delete process.env.TRUST_PROXY;
    expect(configuration().trustProxy).toBe(false);
  });

  it('RETENTION_SCHEDULER_ENABLED behavior is unchanged', () => {
    process.env.RETENTION_SCHEDULER_ENABLED = ' true ';
    expect(configuration().retention.schedulerEnabled).toBe(false);
    process.env.RETENTION_SCHEDULER_ENABLED = 'true';
    expect(configuration().retention.schedulerEnabled).toBe(true);
  });
});
