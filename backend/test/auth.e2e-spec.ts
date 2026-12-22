import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { LoginThrottleService, TokenService } from '../src/auth/services';
import { PrismaService } from '../src/prisma';
import { resetDatabase } from './db-reset';

const REFRESH_COOKIE = 'humans_refresh_token';
const CSRF_COOKIE = 'humans_csrf';

function setCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

function extractCookie(res: request.Response, name: string): string | undefined {
  const match = setCookies(res).find((c) => c.startsWith(`${name}=`));
  return match?.split(';')[0].slice(name.length + 1);
}

function cookieHeader(refreshToken: string, csrfToken: string): string {
  return `${REFRESH_COOKIE}=${refreshToken}; ${CSRF_COOKIE}=${csrfToken}`;
}

describe('Auth (Phase 3 e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let throttle: LoginThrottleService;

  const password = 'Password1234';
  const newPassword = 'NewPassword123';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);
    throttle = app.get(LoginThrottleService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    throttle.reset();
  });

  afterAll(async () => {
    await app.close();
  });

  function register(username: string, passwordValue = password) {
    return request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ username, password: passwordValue, confirmPassword: passwordValue });
  }

  function login(username: string, passwordValue = password) {
    return request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password: passwordValue });
  }

  function refreshRequest(refreshToken: string, csrfToken: string) {
    return request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(refreshToken, csrfToken))
      .set('X-CSRF-Token', csrfToken);
  }

  async function backdateRevokedSession(refreshToken: string, ageMs: number): Promise<void> {
    const tokenService = app.get(TokenService);
    const session = await prisma.session.findUnique({
      where: { tokenHash: tokenService.hashToken(refreshToken) },
    });
    await prisma.session.update({
      where: { id: session!.id },
      data: { revokedAt: new Date(Date.now() - ageMs) },
    });
  }

  it('registers a user', async () => {
    const res = await register('alice').expect(201);
    expect(res.body.username).toBe('alice');
    expect(res.body.role).toBe('USER');
    expect(res.body.passwordHash).toBeUndefined();
  });

  it('persists USER role and ACTIVE status for registered accounts', async () => {
    const res = await register('alice').expect(201);
    expect(res.body.role).toBe('USER');
    const stored = await prisma.user.findUnique({ where: { username: 'alice' } });
    expect(stored).toMatchObject({ role: 'USER', accountStatus: 'ACTIVE' });
  });

  it('rejects role injection and creates no user', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ username: 'mallory', password, confirmPassword: password, role: 'ADMIN' })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(await prisma.user.findUnique({ where: { username: 'mallory' } })).toBeNull();
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(0);
  });

  const unexpectedRegistrationFields: Array<[string, Record<string, unknown>]> = [
    ['accountStatus', { accountStatus: 'DISABLED' }],
    ['id', { id: '00000000-0000-0000-0000-000000000000' }],
    ['deletedAt', { deletedAt: new Date().toISOString() }],
  ];

  it.each(unexpectedRegistrationFields)(
    'rejects unexpected registration field %s',
    async (field, extra) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ username: `unexpected_${field}`, password, confirmPassword: password, ...extra })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(await prisma.user.count()).toBe(0);
    },
  );

  it('leaves existing accounts unchanged when registration is rejected', async () => {
    const existing = await register('alice').expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ username: 'alice', password, confirmPassword: password, role: 'ADMIN' })
      .expect(400);
    const stored = await prisma.user.findUnique({ where: { id: existing.body.id } });
    expect(stored).toMatchObject({ username: 'alice', role: 'USER', accountStatus: 'ACTIVE' });
    expect(await prisma.user.count()).toBe(1);
  });

  it('rejects duplicate username', async () => {
    await register('alice').expect(201);
    const res = await register('alice').expect(409);
    expect(res.body.code).toBe('USERNAME_TAKEN');
  });

  it('rejects weak password', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ username: 'bob', password: 'short', confirmPassword: 'short' })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('logs in a valid user and returns cookies', async () => {
    await register('alice').expect(201);
    const res = await login('alice').expect(200);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.user.username).toBe('alice');
    expect(extractCookie(res, REFRESH_COOKIE)).toBeDefined();
    expect(extractCookie(res, CSRF_COOKIE)).toBeDefined();
    const refreshCookie = setCookies(res).find((c) => c.startsWith(`${REFRESH_COOKIE}=`))!;
    expect(refreshCookie).toContain('HttpOnly');
  });

  it('rejects invalid credentials', async () => {
    await register('alice').expect(201);
    const res = await login('alice', 'WrongPassword123').expect(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects disabled accounts', async () => {
    await register('alice').expect(201);
    await prisma.user.update({ where: { username: 'alice' }, data: { accountStatus: 'DISABLED' } });
    const res = await login('alice').expect(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('creates the initial admin exactly once', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/v1/auth/initial-admin')
      .set('X-Initial-Admin-Secret', process.env.INITIAL_ADMIN_SETUP_SECRET!)
      .send({ username: 'admin', password, confirmPassword: password })
      .expect(201);
    expect(first.body.role).toBe('ADMIN');

    const second = await request(app.getHttpServer())
      .post('/api/v1/auth/initial-admin')
      .set('X-Initial-Admin-Secret', process.env.INITIAL_ADMIN_SETUP_SECRET!)
      .send({ username: 'admin2', password, confirmPassword: password })
      .expect(409);
    expect(second.body.code).toBe('SETUP_ALREADY_COMPLETED');
  });

  it('throttles repeated initial-admin attempts', async () => {
    const previousLimit = process.env.THROTTLE_AUTH_INITIAL_ADMIN_LIMIT;
    process.env.THROTTLE_AUTH_INITIAL_ADMIN_LIMIT = '1';
    try {
      const attempt = () =>
        request(app.getHttpServer())
          .post('/api/v1/auth/initial-admin')
          .set('X-Initial-Admin-Secret', process.env.INITIAL_ADMIN_SETUP_SECRET!)
          .send({ username: 'admin', password, confirmPassword: password });
      await attempt();
      const second = await attempt();
      expect(second.status).toBe(429);
      expect(second.body.code).toBe('RATE_LIMITED');
    } finally {
      process.env.THROTTLE_AUTH_INITIAL_ADMIN_LIMIT = previousLimit ?? '10000';
    }
  });

  it('validates access tokens on protected routes', async () => {
    await register('alice').expect(201);
    const res = await login('alice').expect(200);
    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
    expect(me.body.username).toBe('alice');

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not-a-token')
      .expect(401);
  });

  it('rotates refresh tokens', async () => {
    await register('alice').expect(201);
    const first = await login('alice').expect(200);
    const refresh1 = extractCookie(first, REFRESH_COOKIE)!;
    const csrf1 = extractCookie(first, CSRF_COOKIE)!;

    const second = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(refresh1, csrf1))
      .set('X-CSRF-Token', csrf1)
      .expect(200);

    const refresh2 = extractCookie(second, REFRESH_COOKIE)!;
    expect(refresh2).toBeDefined();
    expect(refresh2).not.toBe(refresh1);
    expect(second.body.accessToken).toBeDefined();
  });

  it('grants access-only grace for a sequential replay within seven seconds', async () => {
    await register('alice').expect(201);
    const first = await login('alice').expect(200);
    const refresh1 = extractCookie(first, REFRESH_COOKIE)!;
    const csrf1 = extractCookie(first, CSRF_COOKIE)!;

    const second = await refreshRequest(refresh1, csrf1).expect(200);
    const refresh2 = extractCookie(second, REFRESH_COOKIE)!;
    const csrf2 = extractCookie(second, CSRF_COOKIE)!;

    const grace = await refreshRequest(refresh1, csrf1).expect(200);
    expect(setCookies(grace)).toHaveLength(0);
    expect(grace.body.accessToken).toBeDefined();

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${grace.body.accessToken}`)
      .expect(200);

    await refreshRequest(refresh2, csrf2).expect(200);
  });

  it('revokes the family when a rotated token is replayed after the grace window', async () => {
    await register('alice').expect(201);
    const first = await login('alice').expect(200);
    const refresh1 = extractCookie(first, REFRESH_COOKIE)!;
    const csrf1 = extractCookie(first, CSRF_COOKIE)!;

    const second = await refreshRequest(refresh1, csrf1).expect(200);
    const refresh2 = extractCookie(second, REFRESH_COOKIE)!;
    const csrf2 = extractCookie(second, CSRF_COOKIE)!;

    await backdateRevokedSession(refresh1, 8_000);

    const replay = await refreshRequest(refresh1, csrf1).expect(401);
    expect(replay.body.code).toBe('SESSION_REVOKED');

    await refreshRequest(refresh2, csrf2).expect(401);
  });

  it('grants access-only grace to the losing concurrent refresh', async () => {
    await register('alice').expect(201);
    const first = await login('alice').expect(200);
    const refresh = extractCookie(first, REFRESH_COOKIE)!;
    const csrf = extractCookie(first, CSRF_COOKIE)!;

    const [a, b] = await Promise.all([
      refreshRequest(refresh, csrf),
      refreshRequest(refresh, csrf),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);

    const withRefreshCookie = [a, b].filter((res) =>
      setCookies(res).some((c) => c.startsWith(`${REFRESH_COOKIE}=`)),
    );
    expect(withRefreshCookie).toHaveLength(1);
    const loser = withRefreshCookie[0] === a ? b : a;
    expect(setCookies(loser)).toHaveLength(0);

    await refreshRequest(
      extractCookie(withRefreshCookie[0], REFRESH_COOKIE)!,
      extractCookie(withRefreshCookie[0], CSRF_COOKIE)!,
    ).expect(200);
  });

  it('rejects grace when the successor was revoked after rotation', async () => {
    await register('alice').expect(201);
    const first = await login('alice').expect(200);
    const refresh1 = extractCookie(first, REFRESH_COOKIE)!;
    const csrf1 = extractCookie(first, CSRF_COOKIE)!;

    const second = await refreshRequest(refresh1, csrf1).expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${second.body.accessToken}`)
      .expect(200);

    const replay = await refreshRequest(refresh1, csrf1).expect(401);
    expect(replay.body.code).toBe('SESSION_REVOKED');
  });

  it('does not grant grace for a logged-out session', async () => {
    await register('alice').expect(201);
    const first = await login('alice').expect(200);
    const refresh = extractCookie(first, REFRESH_COOKIE)!;
    const csrf = extractCookie(first, CSRF_COOKIE)!;

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${first.body.accessToken}`)
      .expect(200);

    const replay = await refreshRequest(refresh, csrf).expect(401);
    expect(replay.body.code).toBe('SESSION_REVOKED');
  });

  it('invalidates the grace access token once the successor rotates again', async () => {
    await register('alice').expect(201);
    const first = await login('alice').expect(200);
    const refresh1 = extractCookie(first, REFRESH_COOKIE)!;
    const csrf1 = extractCookie(first, CSRF_COOKIE)!;

    const second = await refreshRequest(refresh1, csrf1).expect(200);
    const grace = await refreshRequest(refresh1, csrf1).expect(200);

    await refreshRequest(
      extractCookie(second, REFRESH_COOKIE)!,
      extractCookie(second, CSRF_COOKIE)!,
    ).expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${grace.body.accessToken}`)
      .expect(401);
  });

  it('requires CSRF token on refresh', async () => {
    await register('alice').expect(201);
    const res = await login('alice').expect(200);
    const refresh = extractCookie(res, REFRESH_COOKIE)!;
    const csrf = extractCookie(res, CSRF_COOKIE)!;

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(refresh, csrf))
      .expect(403);
  });

  it('logs out the current session', async () => {
    await register('alice').expect(201);
    const res = await login('alice').expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(extractCookie(res, REFRESH_COOKIE)!, extractCookie(res, CSRF_COOKIE)!))
      .set('X-CSRF-Token', extractCookie(res, CSRF_COOKIE)!)
      .expect(401);
  });

  it('logs out all sessions for the user', async () => {
    await register('alice').expect(201);
    const first = await login('alice').expect(200);
    const second = await login('alice').expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${first.body.accessToken}`)
      .expect(200);

    for (const res of [first, second]) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookieHeader(extractCookie(res, REFRESH_COOKIE)!, extractCookie(res, CSRF_COOKIE)!))
        .set('X-CSRF-Token', extractCookie(res, CSRF_COOKIE)!)
        .expect(401);
    }
  });

  it('changes password and revokes other sessions', async () => {
    await register('alice').expect(201);
    await register('bob').expect(201);
    const first = await login('alice').expect(200);
    const second = await login('alice').expect(200);
    const bob = await login('bob').expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${first.body.accessToken}`)
      .send({ currentPassword: password, newPassword, confirmNewPassword: newPassword })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${second.body.accessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(extractCookie(second, REFRESH_COOKIE)!, extractCookie(second, CSRF_COOKIE)!))
      .set('X-CSRF-Token', extractCookie(second, CSRF_COOKIE)!)
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${first.body.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${bob.body.accessToken}`)
      .expect(200);

    await login('alice', password).expect(401);
    await login('alice', newPassword).expect(200);
  });

  it('does not grant grace after the successor is revoked by a password change', async () => {
    await register('alice').expect(201);
    const actor = await login('alice').expect(200);
    const first = await login('alice').expect(200);
    const refresh1 = extractCookie(first, REFRESH_COOKIE)!;
    const csrf1 = extractCookie(first, CSRF_COOKIE)!;

    const second = await refreshRequest(refresh1, csrf1).expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${actor.body.accessToken}`)
      .send({ currentPassword: password, newPassword, confirmNewPassword: newPassword })
      .expect(200);

    const replay = await refreshRequest(refresh1, csrf1).expect(401);
    expect(replay.body.code).toBe('SESSION_REVOKED');

    await refreshRequest(
      extractCookie(second, REFRESH_COOKIE)!,
      extractCookie(second, CSRF_COOKIE)!,
    ).expect(401);
  });

  it('supports admin-initiated single-use password reset', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/initial-admin')
      .set('X-Initial-Admin-Secret', process.env.INITIAL_ADMIN_SETUP_SECRET!)
      .send({ username: 'admin', password: 'AdminPassword123', confirmPassword: 'AdminPassword123' })
      .expect(201);
    const target = await register('target', 'TargetPassword123').expect(201);
    const adminLogin = await login('admin', 'AdminPassword123').expect(200);
    const userLogin = await login('target', 'TargetPassword123').expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/admin-reset-initiate')
      .set('Authorization', `Bearer ${userLogin.body.accessToken}`)
      .send({ userId: target.body.id })
      .expect(403);

    const initiated = await request(app.getHttpServer())
      .post('/api/v1/auth/admin-reset-initiate')
      .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
      .send({ userId: target.body.id })
      .expect(200);
    expect(initiated.headers['cache-control']).toBe('no-store');
    expect(initiated.headers['pragma']).toBe('no-cache');
    const resetToken = initiated.body.resetToken as string;
    expect(resetToken).toBeDefined();

    const storedToken = await prisma.passwordResetToken.findFirst({
      where: { userId: target.body.id },
    });
    expect(storedToken!.tokenHash).toBe(app.get(TokenService).hashToken(resetToken));
    expect(storedToken!.tokenHash).not.toBe(resetToken);
    expect(JSON.stringify(storedToken)).not.toContain(resetToken);

    const auditEntries = await prisma.activityLog.findMany({
      where: { action: 'ADMIN_PASSWORD_RESET_INITIATED' },
    });
    expect(auditEntries.length).toBeGreaterThan(0);
    expect(JSON.stringify(auditEntries)).not.toContain(resetToken);

    const loginHistory = await prisma.loginHistory.findMany({
      where: { userId: target.body.id },
    });
    expect(loginHistory.length).toBeGreaterThan(0);
    expect(JSON.stringify(loginHistory)).not.toContain(resetToken);

    const resetBody = {
      token: resetToken,
      newPassword: 'ResetPassword123',
      confirmNewPassword: 'ResetPassword123',
    };
    const completed = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send(resetBody)
      .expect(200);
    expect(completed.headers['cache-control']).toBe('no-store');
    expect(completed.headers['pragma']).toBe('no-cache');

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${userLogin.body.accessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(extractCookie(userLogin, REFRESH_COOKIE)!, extractCookie(userLogin, CSRF_COOKIE)!))
      .set('X-CSRF-Token', extractCookie(userLogin, CSRF_COOKIE)!)
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
      .expect(200);

    const replay = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send(resetBody)
      .expect(400);
    expect(replay.body.code).toBe('INVALID_RESET_TOKEN');
    expect(JSON.stringify(replay.body)).not.toContain(resetToken);

    await login('target', 'TargetPassword123').expect(401);
    await login('target', 'ResetPassword123').expect(200);
  });

  it('blocks self and peer-admin password resets', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/initial-admin')
      .set('X-Initial-Admin-Secret', process.env.INITIAL_ADMIN_SETUP_SECRET!)
      .send({ username: 'admin', password: 'AdminPassword123', confirmPassword: 'AdminPassword123' })
      .expect(201);
    const admin = await prisma.user.findUnique({ where: { username: 'admin' } });
    const adminLogin = await login('admin', 'AdminPassword123').expect(200);
    const peer = await register('peer', 'PeerPassword123').expect(201);
    await prisma.user.update({ where: { id: peer.body.id }, data: { role: UserRole.ADMIN } });

    const selfReset = await request(app.getHttpServer())
      .post('/api/v1/auth/admin-reset-initiate')
      .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
      .send({ userId: admin!.id })
      .expect(403);
    expect(selfReset.body.code).toBe('CANNOT_MODIFY_SELF');

    const peerReset = await request(app.getHttpServer())
      .post('/api/v1/auth/admin-reset-initiate')
      .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
      .send({ userId: peer.body.id })
      .expect(403);
    expect(peerReset.body.code).toBe('FORBIDDEN');
    expect(await prisma.passwordResetToken.count()).toBe(0);
  });

  it('invalidates prior reset tokens on re-issue and rejects expired tokens', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/initial-admin')
      .set('X-Initial-Admin-Secret', process.env.INITIAL_ADMIN_SETUP_SECRET!)
      .send({ username: 'admin', password: 'AdminPassword123', confirmPassword: 'AdminPassword123' })
      .expect(201);
    const target = await register('target', 'TargetPassword123').expect(201);
    const adminLogin = await login('admin', 'AdminPassword123').expect(200);
    const tokenService = app.get(TokenService);
    const initiate = () =>
      request(app.getHttpServer())
        .post('/api/v1/auth/admin-reset-initiate')
        .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
        .send({ userId: target.body.id })
        .expect(200);

    const first = await initiate();
    const second = await initiate();

    const rows = await prisma.passwordResetToken.findMany({ where: { userId: target.body.id } });
    const firstRow = rows.find((row) => row.tokenHash === tokenService.hashToken(first.body.resetToken));
    const secondRow = rows.find((row) => row.tokenHash === tokenService.hashToken(second.body.resetToken));
    expect(firstRow!.usedAt).not.toBeNull();
    expect(secondRow!.usedAt).toBeNull();

    const stale = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        token: first.body.resetToken,
        newPassword: 'ResetPassword123',
        confirmNewPassword: 'ResetPassword123',
      })
      .expect(400);
    expect(stale.body.code).toBe('INVALID_RESET_TOKEN');
    expect(JSON.stringify(stale.body)).not.toContain(first.body.resetToken);

    const third = await initiate();
    await prisma.passwordResetToken.updateMany({
      where: { userId: target.body.id, usedAt: null },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        token: third.body.resetToken,
        newPassword: 'ResetPassword123',
        confirmNewPassword: 'ResetPassword123',
      })
      .expect(400);
    expect(expired.body.code).toBe('INVALID_RESET_TOKEN');
    expect(JSON.stringify(expired.body)).not.toContain(third.body.resetToken);
  });

  it('throttles repeated failed logins', async () => {
    for (let i = 0; i < 5; i += 1) {
      await login('nobody', 'WrongPassword123').expect(401);
    }
    const res = await login('nobody', 'WrongPassword123').expect(429);
    expect(res.body.code).toBe('RATE_LIMITED');
    const retryAfter = Number(res.headers['retry-after']);
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
  });

  it('resets the failed-login counter after a successful login', async () => {
    await register('alice').expect(201);

    for (let i = 0; i < 4; i += 1) {
      await login('alice', 'WrongPassword123').expect(401);
    }
    await login('alice').expect(200);

    await login('alice', 'WrongPassword123').expect(401);
    await login('alice', 'WrongPassword123').expect(401);
  });
});


