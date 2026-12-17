import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

const LIMIT = 2;
const TTL_MS = 60_000;

const ROUTES: Array<{ name: string; path: string; env: string }> = [
  { name: 'register', path: '/api/v1/auth/register', env: 'THROTTLE_AUTH_REGISTER_LIMIT' },
  { name: 'login', path: '/api/v1/auth/login', env: 'THROTTLE_AUTH_LOGIN_LIMIT' },
  { name: 'refresh', path: '/api/v1/auth/refresh', env: 'THROTTLE_AUTH_REFRESH_LIMIT' },
  { name: 'reset-password', path: '/api/v1/auth/reset-password', env: 'THROTTLE_AUTH_RESET_LIMIT' },
];

describe('Auth route throttling (Phase B e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    for (const route of ROUTES) {
      process.env[route.env] = String(LIMIT);
      process.env[`${route.env.replace(/_LIMIT$/, '_TTL_MS')}`] = String(TTL_MS);
    }

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    for (const route of ROUTES) {
      process.env[route.env] = '10000';
      process.env[`${route.env.replace(/_LIMIT$/, '_TTL_MS')}`] = '60000';
    }
  });

  it.each(ROUTES)(
    'rate limits $name and sets Retry-After',
    async ({ path }) => {
      for (let i = 0; i < LIMIT; i += 1) {
        await request(app.getHttpServer()).post(path).send({});
      }

      const res = await request(app.getHttpServer()).post(path).send({});

      expect(res.status).toBe(429);
      expect(res.body.code).toBe('RATE_LIMITED');
      const retryAfter = Number(res.headers['retry-after']);
      expect(Number.isInteger(retryAfter)).toBe(true);
      expect(retryAfter).toBeGreaterThanOrEqual(1);
      expect(retryAfter).toBeLessThanOrEqual(Math.ceil(TTL_MS / 1000));
    },
  );
});
