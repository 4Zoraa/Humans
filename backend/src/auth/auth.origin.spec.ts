import { HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { AuthService } from './auth.service';

const FRONTEND_URL = 'https://app.example.com';

function createService(nodeEnv: string, frontendUrl = FRONTEND_URL): AuthService {
  const config = {
    get: jest.fn((key: string, fallback?: unknown) => {
      if (key === 'nodeEnv') return nodeEnv;
      if (key === 'frontendUrl') return frontendUrl;
      return fallback;
    }),
  } as unknown as ConfigService;

  return new AuthService(
    {} as never,
    config,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
}

function assertOrigin(service: AuthService, origin?: string): void {
  const request = { headers: { origin } } as Request;
  (
    service as unknown as { assertOrigin: (req: Request) => void }
  ).assertOrigin(request);
}

function expectForbidden(fn: () => void, message: string): void {
  let captured: unknown;
  try {
    fn();
  } catch (error) {
    captured = error;
  }
  expect(captured).toBeInstanceOf(HttpException);
  const exception = captured as HttpException;
  expect(exception.getStatus()).toBe(HttpStatus.FORBIDDEN);
  const body = exception.getResponse() as { code: string; message: string };
  expect(body.code).toBe('FORBIDDEN');
  expect(body.message).toBe(message);
}

describe('AuthService origin validation', () => {
  it('accepts the configured frontend origin in production', () => {
    const service = createService('production');
    expect(() => assertOrigin(service, FRONTEND_URL)).not.toThrow();
  });

  it('accepts a trailing slash on the configured origin', () => {
    const service = createService('production', `${FRONTEND_URL}/`);
    expect(() => assertOrigin(service, FRONTEND_URL)).not.toThrow();
  });

  it('rejects a missing origin in production', () => {
    const service = createService('production');
    expectForbidden(() => assertOrigin(service), 'Missing request origin');
  });

  it('rejects arbitrary origins in production', () => {
    const service = createService('production');
    expectForbidden(
      () => assertOrigin(service, 'https://evil.example.com'),
      'Origin not allowed',
    );
  });

  it('rejects origins with a different scheme or port in production', () => {
    const service = createService('production');
    expectForbidden(
      () => assertOrigin(service, 'http://app.example.com'),
      'Origin not allowed',
    );
    expectForbidden(
      () => assertOrigin(service, 'https://app.example.com:8443'),
      'Origin not allowed',
    );
  });

  it('fails closed when no frontend origin is configured in production', () => {
    const service = createService('production', '');
    expectForbidden(
      () => assertOrigin(service, FRONTEND_URL),
      'Origin not allowed',
    );
  });

  it('is permissive for any origin outside production', () => {
    const service = createService('development');
    expect(() => assertOrigin(service, 'https://evil.example.com')).not.toThrow();
    expect(() => assertOrigin(service, 'http://localhost:5173')).not.toThrow();
  });

  it('is permissive for missing origins outside production', () => {
    const service = createService('test');
    expect(() => assertOrigin(service)).not.toThrow();
  });
});

async function captureInitialAdminError(
  service: AuthService,
  origin?: string,
): Promise<HttpException> {
  const request = { headers: { origin } } as Request;
  try {
    await service.initialAdmin({} as never, 'setup-secret', request);
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    return error as HttpException;
  }
  throw new Error('expected initialAdmin to throw');
}

describe('AuthService initial-admin origin validation', () => {
  it('rejects a missing origin in production before checking the setup secret', async () => {
    const error = await captureInitialAdminError(createService('production'));
    expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
    expect((error.getResponse() as { message: string }).message).toBe(
      'Missing request origin',
    );
  });

  it('rejects an arbitrary origin in production', async () => {
    const error = await captureInitialAdminError(
      createService('production'),
      'https://evil.example.com',
    );
    expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
    expect((error.getResponse() as { message: string }).message).toBe(
      'Origin not allowed',
    );
  });

  it('passes the origin gate with the configured origin and then enforces the setup secret', async () => {
    const error = await captureInitialAdminError(
      createService('production'),
      FRONTEND_URL,
    );
    expect((error.getResponse() as { code: string }).code).toBe(
      'INVALID_SETUP_SECRET',
    );
  });

  it('does not require an origin outside production', async () => {
    const error = await captureInitialAdminError(createService('test'));
    expect((error.getResponse() as { code: string }).code).toBe(
      'INVALID_SETUP_SECRET',
    );
  });
});
