import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { LoginThrottleService } from '../src/auth/services';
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

  it('rejects refresh token reuse and revokes the family', async () => {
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
    const csrf2 = extractCookie(second, CSRF_COOKIE)!;

    const reuse = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(refresh1, csrf1))
      .set('X-CSRF-Token', csrf1)
      .expect(401);
    expect(reuse.body.code).toBe('SESSION_REVOKED');

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(refresh2, csrf2))
      .set('X-CSRF-Token', csrf2)
      .expect(401);
  });

  it('revokes the family on concurrent refresh replay', async () => {
    await register('alice').expect(201);
    const first = await login('alice').expect(200);
    const refresh = extractCookie(first, REFRESH_COOKIE)!;
    const csrf = extractCookie(first, CSRF_COOKIE)!;

    const send = () =>
      request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookieHeader(refresh, csrf))
        .set('X-CSRF-Token', csrf);

    const [a, b] = await Promise.all([send(), send()]);
    expect([a.status, b.status].sort()).toEqual([200, 401]);

    const winner = a.status === 200 ? a : b;
    const winnerRefresh = extractCookie(winner, REFRESH_COOKIE)!;
    const winnerCsrf = extractCookie(winner, CSRF_COOKIE)!;
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(winnerRefresh, winnerCsrf))
      .set('X-CSRF-Token', winnerCsrf)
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
    const first = await login('alice').expect(200);
    const second = await login('alice').expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${first.body.accessToken}`)
      .send({ currentPassword: password, newPassword, confirmNewPassword: newPassword })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader(extractCookie(second, REFRESH_COOKIE)!, extractCookie(second, CSRF_COOKIE)!))
      .set('X-CSRF-Token', extractCookie(second, CSRF_COOKIE)!)
      .expect(401);

    await login('alice', password).expect(401);
    await login('alice', newPassword).expect(200);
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
    const resetToken = initiated.body.resetToken as string;
    expect(resetToken).toBeDefined();

    const resetBody = {
      token: resetToken,
      newPassword: 'ResetPassword123',
      confirmNewPassword: 'ResetPassword123',
    };
    await request(app.getHttpServer()).post('/api/v1/auth/reset-password').send(resetBody).expect(200);

    const replay = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send(resetBody)
      .expect(400);
    expect(replay.body.code).toBe('INVALID_RESET_TOKEN');

    await login('target', 'TargetPassword123').expect(401);
    await login('target', 'ResetPassword123').expect(200);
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


