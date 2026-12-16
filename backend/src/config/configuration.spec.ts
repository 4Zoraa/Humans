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
