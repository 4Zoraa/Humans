import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { CookieService } from './cookie.service';

const REFRESH_COOKIE = 'humans_refresh_token';
const CSRF_COOKIE = 'humans_csrf';

function createConfig(overrides: Record<string, unknown> = {}): ConfigService {
  const values: Record<string, unknown> = {
    'cookie.secure': true,
    'cookie.sameSite': 'lax',
    'cookie.domain': undefined,
    'cookie.refreshName': REFRESH_COOKIE,
    'cookie.csrfName': CSRF_COOKIE,
    ...overrides,
  };

  return {
    get: jest.fn((key: string, fallback?: unknown) =>
      key in values ? values[key] : fallback,
    ),
  } as unknown as ConfigService;
}

function createResponse(): {
  cookie: jest.Mock;
  clearCookie: jest.Mock;
  response: Response;
} {
  const cookie = jest.fn();
  const clearCookie = jest.fn();
  return {
    cookie,
    clearCookie,
    response: { cookie, clearCookie } as unknown as Response,
  };
}

describe('CookieService', () => {
  it('sets the refresh cookie as secure and HttpOnly', () => {
    const { cookie, response } = createResponse();
    const service = new CookieService(createConfig());

    service.setRefreshToken(response, 'refresh-token', 60_000);

    expect(cookie).toHaveBeenCalledTimes(1);
    expect(cookie).toHaveBeenCalledWith(
      REFRESH_COOKIE,
      'refresh-token',
      expect.objectContaining({
        secure: true,
        httpOnly: true,
        sameSite: 'lax',
        path: '/api/v1/auth',
        maxAge: 60_000,
      }),
    );
  });

  it('sets the CSRF cookie as secure but not HttpOnly', () => {
    const { cookie, response } = createResponse();
    const service = new CookieService(createConfig());

    service.setCsrfToken(response, 'csrf-token', 30_000);

    expect(cookie).toHaveBeenCalledTimes(1);
    expect(cookie).toHaveBeenCalledWith(
      CSRF_COOKIE,
      'csrf-token',
      expect.objectContaining({
        secure: true,
        httpOnly: false,
        sameSite: 'lax',
        path: '/',
        maxAge: 30_000,
      }),
    );
  });

  it('clears the refresh cookie with secure and HttpOnly options', () => {
    const { clearCookie, response } = createResponse();
    const service = new CookieService(createConfig());

    service.clearRefreshToken(response);

    expect(clearCookie).toHaveBeenCalledTimes(1);
    expect(clearCookie).toHaveBeenCalledWith(
      REFRESH_COOKIE,
      expect.objectContaining({
        secure: true,
        httpOnly: true,
        sameSite: 'lax',
        path: '/api/v1/auth',
      }),
    );
  });

  it('clears the CSRF cookie with secure but non-HttpOnly options', () => {
    const { clearCookie, response } = createResponse();
    const service = new CookieService(createConfig());

    service.clearCsrfToken(response);

    expect(clearCookie).toHaveBeenCalledTimes(1);
    expect(clearCookie).toHaveBeenCalledWith(
      CSRF_COOKIE,
      expect.objectContaining({
        secure: true,
        httpOnly: false,
        sameSite: 'lax',
        path: '/',
      }),
    );
  });

  it('propagates configured names, SameSite and domain to every cookie', () => {
    const { cookie, clearCookie, response } = createResponse();
    const service = new CookieService(
      createConfig({
        'cookie.sameSite': 'strict',
        'cookie.domain': '.example.com',
        'cookie.refreshName': 'custom_refresh',
        'cookie.csrfName': 'custom_csrf',
      }),
    );

    service.setRefreshToken(response, 'refresh-token', 1_000);
    service.setCsrfToken(response, 'csrf-token', 2_000);
    service.clearRefreshToken(response);
    service.clearCsrfToken(response);

    expect(cookie.mock.calls[0][0]).toBe('custom_refresh');
    expect(cookie.mock.calls[1][0]).toBe('custom_csrf');
    expect(clearCookie.mock.calls[0][0]).toBe('custom_refresh');
    expect(clearCookie.mock.calls[1][0]).toBe('custom_csrf');

    for (const call of cookie.mock.calls) {
      expect(call[2]).toMatchObject({
        secure: true,
        sameSite: 'strict',
        domain: '.example.com',
      });
    }
    for (const call of clearCookie.mock.calls) {
      expect(call[1]).toMatchObject({
        secure: true,
        sameSite: 'strict',
        domain: '.example.com',
      });
    }
  });
});
