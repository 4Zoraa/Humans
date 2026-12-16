import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NotificationType, UserRole } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { LoginThrottleService } from '../src/auth/services';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma';

const API = '/api/v1';
const password = 'Password1234';

async function resetDb(prisma: PrismaService) {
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

describe('Notification mutations (Phase 7 e2e)', () => {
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
    return request(server)
      .post(`${API}/auth/login`)
      .send({ username, password });
  }

  async function createUser(username: string, role: UserRole = UserRole.USER) {
    const created = await register(username).expect(201);
    if (role !== UserRole.USER) {
      await prisma.user.update({ where: { id: created.body.id }, data: { role } });
    }
    const session = await login(username).expect(200);
    return { id: created.body.id as string, token: session.body.accessToken as string };
  }

  function get(path: string, token?: string) {
    const req = request(server).get(`${API}${path}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  }

  function post(path: string, token?: string, body: object = {}) {
    const req = request(server).post(`${API}${path}`).send(body);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  }

  function patch(path: string, token: string) {
    return request(server)
      .patch(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
  }

  async function createUsers() {
    const alice = await createUser('alice');
    const bob = await createUser('bob');
    return { alice, bob };
  }

  async function seedNotifications(recipientId: string, count: number) {
    const created = [] as string[];
    for (let i = 0; i < count; i++) {
      const notification = await prisma.notification.create({
        data: {
          recipientId,
          title: `Notification ${i}`,
          message: `Message ${i}`,
          notificationType: NotificationType.SYSTEM_NOTICE,
        },
      });
      created.push(notification.id);
    }
    return created;
  }

  it('rejects unauthenticated notification mutations', async () => {
    const id = '00000000-0000-0000-0000-000000000000';
    await request(server).patch(`${API}/notifications/${id}/read`).expect(401);
    await post('/notifications/read-all').expect(401);
    await get('/notifications').expect(401);
  });

  it('lists notifications and filters unread ones', async () => {
    const { alice, bob } = await createUsers();
    await seedNotifications(alice.id, 3);
    const [firstId] = await seedNotifications(alice.id, 1);
    await patch(`/notifications/${firstId}/read`, alice.token).expect(200);
    await seedNotifications(bob.id, 5);

    const all = await get('/notifications', alice.token).expect(200);
    expect(all.body.total).toBe(4);

    const unread = await get('/notifications?unread=true', alice.token).expect(200);
    expect(unread.body.total).toBe(3);

    const read = await get('/notifications?unread=false', alice.token).expect(200);
    expect(read.body.total).toBe(1);

    const bobAll = await get('/notifications', bob.token).expect(200);
    expect(bobAll.body.total).toBe(5);
    expect(bobAll.body.items.map((i: { id: string }) => i.id)).not.toContain(firstId);

    const badFilter = await get('/notifications?unread=maybe', alice.token).expect(400);
    expect(badFilter.body.code).toBe('VALIDATION_ERROR');
  });

  it('marks a single notification as read, idempotently', async () => {
    const { alice } = await createUsers();
    const [id] = await seedNotifications(alice.id, 1);

    const first = await patch(`/notifications/${id}/read`, alice.token).expect(200);
    expect(first.body.readAt).toBeTruthy();

    const second = await patch(`/notifications/${id}/read`, alice.token).expect(200);
    expect(second.body.readAt).toBe(first.body.readAt);

    const unread = await get('/notifications?unread=true', alice.token).expect(200);
    expect(unread.body.total).toBe(0);
  });

  it('marks all notifications as read for the caller only', async () => {
    const { alice, bob } = await createUsers();
    await seedNotifications(alice.id, 4);
    await seedNotifications(bob.id, 2);

    const result = await post('/notifications/read-all', alice.token).expect(200);
    expect(result.body.updated).toBe(4);

    const aliceUnread = await get('/notifications?unread=true', alice.token).expect(200);
    expect(aliceUnread.body.total).toBe(0);

    const bobUnread = await get('/notifications?unread=true', bob.token).expect(200);
    expect(bobUnread.body.total).toBe(2);

    const again = await post('/notifications/read-all', alice.token).expect(200);
    expect(again.body.updated).toBe(0);
  });

  it('blocks notification access across users', async () => {
    const { alice, bob } = await createUsers();
    const [aliceNotification] = await seedNotifications(alice.id, 1);

    await get(`/notifications/${aliceNotification}`, bob.token).expect(404);
    const readAttempt = await patch(`/notifications/${aliceNotification}/read`, bob.token);
    expect(readAttempt.status).toBe(404);
    expect(readAttempt.body.code).toBe('NOT_FOUND');

    await patch(
      '/notifications/00000000-0000-0000-0000-000000000000/read',
      alice.token,
    ).expect(404);

    const stored = await prisma.notification.findUnique({
      where: { id: aliceNotification },
    });
    expect(stored?.readAt).toBeFalsy();

    await get('/notifications', bob.token).expect(200);
  });

  it('keeps the notification detail read endpoint working', async () => {
    const { alice } = await createUsers();
    const [id] = await seedNotifications(alice.id, 1);

    const detail = await get(`/notifications/${id}`, alice.token).expect(200);
    expect(detail.body.id).toBe(id);
    expect(detail.body.title).toBe('Notification 0');
    expect(detail.body.readAt).toBeFalsy();
  });
});
