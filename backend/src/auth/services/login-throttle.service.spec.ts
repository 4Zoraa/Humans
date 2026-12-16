import { HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoginThrottleService } from './login-throttle.service';

interface Options {
  limit?: number;
  ttlMs?: number;
  maxBuckets?: number;
}

function createService(options: Options = {}): LoginThrottleService {
  const limit = options.limit ?? 5;
  const ttlMs = options.ttlMs ?? 60_000;
  const maxBuckets = options.maxBuckets ?? 10_000;
  const config = {
    get: jest.fn((key: string, fallback?: unknown) => {
      switch (key) {
        case 'throttle.loginLimit':
          return limit;
        case 'throttle.loginTtlMs':
          return ttlMs;
        case 'throttle.loginMaxBuckets':
          return maxBuckets;
        default:
          return fallback;
      }
    }),
  } as unknown as ConfigService;
  return new LoginThrottleService(config);
}

function fail(service: LoginThrottleService, key: string): void {
  service.acquire(key);
  service.recordFailure(key);
}

function expectRateLimited(fn: () => void): HttpException {
  let captured: unknown;
  try {
    fn();
  } catch (error) {
    captured = error;
  }
  expect(captured).toBeInstanceOf(HttpException);
  const exception = captured as HttpException;
  expect(exception.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
  const body = exception.getResponse() as { code: string; retryAfter?: number };
  expect(body.code).toBe('RATE_LIMITED');
  expect(typeof body.retryAfter).toBe('number');
  expect(body.retryAfter).toBeGreaterThanOrEqual(1);
  expect(body.retryAfter).toBeLessThanOrEqual(60);
  return exception;
}

describe('LoginThrottleService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('counts failed attempts and blocks once the limit is reached', () => {
    const service = createService({ limit: 3 });

    fail(service, 'k');
    fail(service, 'k');
    fail(service, 'k');

    expectRateLimited(() => service.acquire('k'));
  });

  it('does not count successful attempts', () => {
    const service = createService({ limit: 2 });

    service.acquire('k');
    service.recordSuccess('k');
    service.acquire('k');
    service.recordSuccess('k');

    expect(() => service.acquire('k')).not.toThrow();
    service.release('k');
  });

  it('resets the counter for the key after a successful login', () => {
    const service = createService({ limit: 3 });

    fail(service, 'k');
    fail(service, 'k');
    service.acquire('k');
    service.recordSuccess('k');

    fail(service, 'k');
    fail(service, 'k');
    fail(service, 'k');

    expectRateLimited(() => service.acquire('k'));
  });

  it('resets only the matching key', () => {
    const service = createService({ limit: 2 });

    fail(service, 'alice');
    fail(service, 'bob');
    fail(service, 'bob');

    service.acquire('alice');
    service.recordSuccess('alice');

    fail(service, 'alice');

    expect(() => service.acquire('alice')).not.toThrow();
    service.release('alice');
    expectRateLimited(() => service.acquire('bob'));
  });

  it('expires counters after the TTL window', () => {
    const service = createService({ limit: 2, ttlMs: 60_000 });

    fail(service, 'k');
    fail(service, 'k');
    expectRateLimited(() => service.acquire('k'));

    jest.advanceTimersByTime(60_001);

    expect(() => service.acquire('k')).not.toThrow();
    service.release('k');
  });

  it('evicts the least recently used bucket when at capacity', () => {
    const service = createService({ limit: 2, maxBuckets: 2 });

    fail(service, 'a');
    fail(service, 'b');
    fail(service, 'b');

    service.acquire('a');
    service.release('a');

    service.acquire('c');

    expect(service.size).toBe(2);
    expect(service.has('a')).toBe(true);
    expect(service.has('b')).toBe(false);
    expect(service.has('c')).toBe(true);

    fail(service, 'a');
    expectRateLimited(() => service.acquire('a'));
  });

  it('never grows beyond the bucket capacity', () => {
    const service = createService({ limit: 5, maxBuckets: 3 });

    for (let i = 0; i < 20; i += 1) {
      fail(service, `user-${i}`);
    }

    expect(service.size).toBeLessThanOrEqual(3);
  });

  it('reserves in-flight attempts so concurrent requests cannot bypass the limit', () => {
    const service = createService({ limit: 2 });

    service.acquire('k');
    service.acquire('k');

    expectRateLimited(() => service.acquire('k'));

    service.release('k');
    service.release('k');
  });

  it('releases a reservation when authentication errors unexpectedly', () => {
    const service = createService({ limit: 1 });

    service.acquire('k');
    service.release('k');

    expect(() => service.acquire('k')).not.toThrow();
    service.release('k');
  });

  it('returns a Retry-After value derived from the window', () => {
    const service = createService({ limit: 1, ttlMs: 60_000 });

    fail(service, 'k');
    jest.advanceTimersByTime(15_000);

    const exception = expectRateLimited(() => service.acquire('k'));
    const body = exception.getResponse() as { retryAfter: number };
    expect(body.retryAfter).toBe(45);
  });
});
