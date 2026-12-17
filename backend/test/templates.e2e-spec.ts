import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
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

describe('Template mutations (Phase 7 e2e)', () => {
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

  function patch(path: string, token: string, body: object) {
    return request(server)
      .patch(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  function del(path: string, token: string) {
    return request(server)
      .delete(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function createUsers() {
    const alice = await createUser('alice');
    const bob = await createUser('bob');
    const admin = await createUser('admin', UserRole.ADMIN);
    return { alice, bob, admin };
  }

  const validTemplate = {
    name: 'My letter template',
    description: 'Standard heading',
    content: 'Dear {{name}}, ...',
  };

  it('rejects unauthenticated template mutations', async () => {
    const id = '00000000-0000-0000-0000-000000000000';
    await post('/templates').expect(401);
    await request(server).patch(`${API}/templates/${id}`).send({}).expect(401);
    await request(server).delete(`${API}/templates/${id}`).expect(401);
  });

  it('creates, lists, updates and deletes a personal template', async () => {
    const { alice } = await createUsers();

    const created = await post('/templates', alice.token, validTemplate).expect(201);
    expect(created.body.id).toBeTruthy();
    expect(created.body.ownerId).toBe(alice.id);
    expect(created.body.isSystemTemplate).toBe(false);
    expect(created.body.content).toBe(validTemplate.content);

    const list = await get('/templates', alice.token).expect(200);
    expect(list.body.items.map((i: { id: string }) => i.id)).toContain(created.body.id);

    const detail = await get(`/templates/${created.body.id}`, alice.token).expect(200);
    expect(detail.body.content).toBe(validTemplate.content);

    const updated = await patch(`/templates/${created.body.id}`, alice.token, {
      name: 'Renamed template',
      content: 'Updated body',
    }).expect(200);
    expect(updated.body.name).toBe('Renamed template');
    expect(updated.body.content).toBe('Updated body');
    expect(updated.body.description).toBe(validTemplate.description);

    const removed = await del(`/templates/${created.body.id}`, alice.token).expect(200);
    expect(removed.body.success).toBe(true);

    await get(`/templates/${created.body.id}`, alice.token).expect(404);
    const afterDelete = await get('/templates', alice.token).expect(200);
    expect(afterDelete.body.items.map((i: { id: string }) => i.id)).not.toContain(created.body.id);

    await del(`/templates/${created.body.id}`, alice.token).expect(404);
  });

  it('rejects invalid template payloads', async () => {
    const { alice } = await createUsers();

    const missingName = await post('/templates', alice.token, { content: 'body' }).expect(400);
    expect(missingName.body.code).toBe('VALIDATION_ERROR');

    const missingContent = await post('/templates', alice.token, { name: 'n' }).expect(400);
    expect(missingContent.body.code).toBe('VALIDATION_ERROR');

    const unknownField = await post('/templates', alice.token, {
      ...validTemplate,
      ownerId: 'hacked',
    }).expect(400);
    expect(unknownField.body.code).toBe('VALIDATION_ERROR');

    const badUpdate = await patch(
      '/templates/00000000-0000-0000-0000-000000000000',
      alice.token,
      { name: '' },
    ).expect(400);
    expect(badUpdate.body.code).toBe('VALIDATION_ERROR');
  });

  it('never lets another user or an admin modify personal templates', async () => {
    const { alice, bob, admin } = await createUsers();
    const created = await post('/templates', alice.token, validTemplate).expect(201);

    const byBob = await patch(`/templates/${created.body.id}`, bob.token, {
      name: 'Stolen',
    }).expect(404);
    expect(byBob.body.code).toBe('NOT_FOUND');

    const byAdmin = await patch(`/templates/${created.body.id}`, admin.token, {
      name: 'Admin takeover',
    }).expect(404);
    expect(byAdmin.body.code).toBe('NOT_FOUND');

    await del(`/templates/${created.body.id}`, bob.token).expect(404);
    await del(`/templates/${created.body.id}`, admin.token).expect(404);

    const detail = await get(`/templates/${created.body.id}`, alice.token).expect(200);
    expect(detail.body.name).toBe(validTemplate.name);

    const adminList = await get('/templates', admin.token).expect(200);
    expect(adminList.body.items.map((i: { id: string }) => i.id)).not.toContain(created.body.id);
  });

  it('keeps system templates readable but immutable', async () => {
    const { alice } = await createUsers();
    const system = await prisma.documentTemplate.create({
      data: {
        ownerId: null,
        name: 'System template',
        content: 'SYSTEM CONTENT',
        isSystemTemplate: true,
      },
    });

    const list = await get('/templates', alice.token).expect(200);
    expect(list.body.items.map((i: { id: string }) => i.id)).toContain(system.id);

    const detail = await get(`/templates/${system.id}`, alice.token).expect(200);
    expect(detail.body.isSystemTemplate).toBe(true);

    await patch(`/templates/${system.id}`, alice.token, { name: 'Hacked' }).expect(404);
    await del(`/templates/${system.id}`, alice.token).expect(404);

    const stored = await prisma.documentTemplate.findUnique({ where: { id: system.id } });
    expect(stored?.name).toBe('System template');
    expect(stored?.content).toBe('SYSTEM CONTENT');
  });

  it('audits template mutations without sensitive content', async () => {
    const { alice } = await createUsers();
    const created = await post('/templates', alice.token, validTemplate).expect(201);
    await patch(`/templates/${created.body.id}`, alice.token, { name: 'Renamed' }).expect(200);
    await del(`/templates/${created.body.id}`, alice.token).expect(200);

    for (const action of ['TEMPLATE_CREATED', 'TEMPLATE_UPDATED', 'TEMPLATE_DELETED']) {
      const activity = await get(`/users/me/activity?action=${action}`, alice.token).expect(200);
      expect(activity.body.total).toBe(1);
      expect(activity.body.items[0].entityId).toBe(created.body.id);
    }

    const all = await get('/users/me/activity', alice.token).expect(200);
    expect(JSON.stringify(all.body)).not.toContain(validTemplate.content);
    expect(JSON.stringify(all.body)).not.toContain(validTemplate.name);
  });
});
