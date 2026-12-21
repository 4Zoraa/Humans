import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { LoginThrottleService } from '../src/auth/services';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { applyProxyTrust } from '../src/config/proxy-trust';
import { PrismaService } from '../src/prisma';
import { resetDatabase } from './db-reset';

describe('Proxy trust (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let throttle: LoginThrottleService;

  const password = 'Password1234';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    applyProxyTrust(app.getHttpAdapter().getInstance(), true);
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

  function register(username: string) {
    return request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ username, password, confirmPassword: password });
  }

  function login(username: string, forwardedFor: string, passwordValue = password) {
    return request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', forwardedFor)
      .send({ username, password: passwordValue });
  }

  it('derives the client IP from the single trusted proxy hop', async () => {
    await register('alice').expect(201);

    await login('alice', '203.0.113.99, 198.51.100.10', 'WrongPassword123').expect(401);

    const entry = await prisma.loginHistory.findFirst({
      where: { attemptedUsername: 'alice' },
      orderBy: { createdAt: 'desc' },
    });
    expect(entry?.ipAddress).toBe('198.51.100.10');
  });

  it('isolates login throttle buckets per client IP', async () => {
    await register('alice').expect(201);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await login('alice', '198.51.100.10', 'WrongPassword123').expect(401);
    }
    await login('alice', '198.51.100.10').expect(429);
    await login('alice', '198.51.100.11').expect(200);
  });

  it('ignores spoofed left-side entries when keying the login throttle', async () => {
    await register('alice').expect(201);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await login('alice', `10.0.0.${attempt}, 198.51.100.20`, 'WrongPassword123').expect(401);
    }
    await login('alice', '10.0.0.99, 198.51.100.20').expect(429);
    await login('alice', '198.51.100.21').expect(200);
  });
});
