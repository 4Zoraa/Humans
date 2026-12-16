import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { LoginThrottleService } from '../src/auth/services';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { HealthController } from '../src/health/health.controller';
import { HealthService } from '../src/health/health.service';
import { PrismaService } from '../src/prisma';

const API = '/api/v1';
const password = 'Password1234';

async function resetDb(prisma: PrismaService) {
  await prisma.googleDriveConnection.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.loginHistory.deleteMany();
  await prisma.activityLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.disposition.deleteMany();
  await prisma.documentFile.deleteMany();
  await prisma.documentRevision.deleteMany();
  await prisma.document.deleteMany();
  await prisma.documentTemplate.deleteMany();
  await prisma.organizationProfile.deleteMany();
  await prisma.importJob.deleteMany();
  await prisma.exportJob.deleteMany();
  await prisma.session.deleteMany();
  await prisma.systemSetting.deleteMany();
  await prisma.user.deleteMany();
}

describe('Health endpoints (Phase 16 e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let throttle: LoginThrottleService;
  let server: ReturnType<INestApplication['getHttpServer']>;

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
    server = app.getHttpServer();
  });

  beforeEach(async () => {
    await resetDb(prisma);
    throttle.reset();
  });

  afterAll(async () => {
    await app.close();
  });

  function register(username: string) {
    return request(server)
      .post(`${API}/auth/register`)
      .send({ username, password, confirmPassword: password });
  }

  function login(username: string) {
    return request(server).post(`${API}/auth/login`).send({ username, password });
  }

  async function createUser(username: string, role: UserRole = UserRole.USER) {
    const created = await register(username).expect(201);
    if (role !== UserRole.USER) {
      await prisma.user.update({ where: { id: created.body.id }, data: { role } });
    }
    const session = await login(username).expect(200);
    return { id: created.body.id as string, token: session.body.accessToken as string };
  }

  function getHealth(token?: string) {
    const req = request(server).get(`${API}/health`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  }

  function getAdminHealth(token?: string) {
    const req = request(server).get(`${API}/admin/health`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  }

  it('returns only minimal public status with no database details', async () => {
    const response = await getHealth().expect(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(Object.keys(response.body)).toEqual(['status']);
    expect(response.text).not.toMatch(/database|mysql|humans-backend|latency/i);
  });

  it('rejects unauthenticated access to admin diagnostics', async () => {
    const response = await getAdminHealth().expect(401);
    expect(response.body.code).toBe('UNAUTHENTICATED');
  });

  it('rejects regular users from admin diagnostics', async () => {
    const alice = await createUser('alice');
    const response = await getAdminHealth(alice.token).expect(403);
    expect(response.body.code).toBe('FORBIDDEN');
  });

  it('allows administrators to read detailed diagnostics', async () => {
    const admin = await createUser('admin', UserRole.ADMIN);
    const response = await getAdminHealth(admin.token).expect(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.service).toBe('humans-backend');
    expect(response.body.database).toBe('up');
    expect(typeof response.body.databaseLatencyMs).toBe('number');
    expect(response.body.databaseLatencyMs).toBeGreaterThanOrEqual(0);
    expect(typeof response.body.uptimeSeconds).toBe('number');
    expect(response.body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(response.body.timestamp))).toBe(false);
    expect(response.text).not.toMatch(/mysql|password|secret|DATABASE_URL/i);
  });
});

describe('Public health when the database is unavailable', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        HealthService,
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: jest.fn().mockRejectedValue(new Error('connection refused')),
          },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports unhealthy (never a false ok) with 503', async () => {
    const response = await request(app.getHttpServer())
      .get(`${API}/health`)
      .expect(503);
    expect(response.body).toEqual({ status: 'error' });
    expect(Object.keys(response.body)).toEqual(['status']);
  });
});
