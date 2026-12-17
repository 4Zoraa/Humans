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

describe('Phase 9 disposition system (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let throttle: LoginThrottleService;
  let server: ReturnType<INestApplication['getHttpServer']>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);
    throttle = app.get(LoginThrottleService);
    server = app.getHttpServer();
  });

  beforeEach(async () => { await resetDb(prisma); throttle.reset(); });
  afterAll(async () => { await app.close(); });

  function register(username: string) {
    return request(server).post(`${API}/auth/register`).send({ username, password, confirmPassword: password });
  }
  function login(username: string) {
    return request(server).post(`${API}/auth/login`).send({ username, password });
  }
  async function createUser(username: string, role: UserRole = UserRole.USER) {
    const created = await register(username).expect(201);
    if (role !== UserRole.USER) await prisma.user.update({ where: { id: created.body.id }, data: { role } });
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
    return request(server).patch(`${API}${path}`).set('Authorization', `Bearer ${token}`).send(body);
  }
  async function createUsers() {
    const alice = await createUser('alice');
    const bob = await createUser('bob');
    const admin = await createUser('admin', UserRole.ADMIN);
    return { alice, bob, admin };
  }
  const validDocument = {
    documentType: 'INCOMING_LETTER', documentNumber: '001/PHASE9/2026', title: 'Quarterly report',
    subject: 'Q4 summary', content: 'CONFIDENTIAL BODY', senderName: 'Sender Ltd',
    recipientName: 'Recipient Inc', documentDate: '2026-01-15', receivedDate: '2026-01-16',
  };

  it('rejects unauthenticated disposition mutations', async () => {
    await post('/dispositions').send({ documentId: '00000000-0000-0000-0000-000000000000' }).expect(401);
    await get('/dispositions').expect(401);
  });

  it('lets an owner forward a document to an authorized recipient', async () => {
    const { alice, bob } = await createUsers();
    const document = await post('/documents', alice.token, validDocument).expect(201);
    const documentId = document.body.id;
    const created = await post('/dispositions', alice.token, { documentId, recipientUserIds: [bob.id], dispositionType: 'FORWARD', instruction: 'Please review this letter' }).expect(201);
    expect(created.body.length).toBe(1);
    expect(created.body[0].senderId).toBe(alice.id);
    expect(created.body[0].recipientId).toBe(bob.id);
    expect(created.body[0].status).toBe('PENDING');

    const list = await get('/dispositions', alice.token).expect(200);
    expect(list.body.total).toBe(1);
    const received = await get('/dispositions', bob.token).expect(200);
    expect(received.body.total).toBe(1);
    const detail = await get(`/dispositions/${created.body[0].id}`, bob.token).expect(200);
    expect(detail.body.id).toBe(created.body[0].id);
  });

  it('validates recipient and document ownership for dispositions', async () => {
    const { alice, bob } = await createUsers();
    const document = await post('/documents', alice.token, validDocument).expect(201);
    const badRecipient = await post('/dispositions', alice.token, { documentId: document.body.id, recipientUserIds: ['00000000-0000-0000-0000-000000009999'], dispositionType: 'FORWARD' }).expect(404);
    expect(badRecipient.body.code).toBe('NOT_FOUND');
    const foreignDocument = await post('/documents', bob.token, validDocument).expect(201);
    const foreignDisposition = await post('/dispositions', alice.token, { documentId: foreignDocument.body.id, recipientUserIds: [bob.id], dispositionType: 'FORWARD' }).expect(404);
    expect(foreignDisposition.body.code).toBe('NOT_FOUND');
  });

  it('lets the recipient advance and complete the disposition', async () => {
    const { alice, bob } = await createUsers();
    const document = await post('/documents', alice.token, validDocument).expect(201);
    const created = await post('/dispositions', alice.token, { documentId: document.body.id, recipientUserIds: [bob.id], dispositionType: 'FORWARD', instruction: 'Please review' }).expect(201);
    const dispositionId = created.body[0].id;
    const inProgress = await patch(`/dispositions/${dispositionId}`, bob.token, { status: 'IN_PROGRESS' }).expect(200);
    expect(inProgress.body.status).toBe('IN_PROGRESS');
    const completed = await patch(`/dispositions/${dispositionId}`, bob.token, { status: 'COMPLETED', instruction: 'Reviewed and filed' }).expect(200);
    expect(completed.body.status).toBe('COMPLETED');
    const invalid = await patch(`/dispositions/${dispositionId}`, bob.token, { status: 'IN_PROGRESS' }).expect(400);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');
    const senderUpdate = await patch(`/dispositions/${dispositionId}`, alice.token, { status: 'COMPLETED' }).expect(403);
    expect(senderUpdate.body.code).toBe('FORBIDDEN');
  });

  it('revokes a disposition and blocks recipient access afterwards', async () => {
    const { alice, bob } = await createUsers();
    const document = await post('/documents', alice.token, validDocument).expect(201);
    const created = await post('/dispositions', alice.token, { documentId: document.body.id, recipientUserIds: [bob.id], dispositionType: 'FORWARD' }).expect(201);
    const dispositionId = created.body[0].id;
    const beforeRevoke = await get(`/documents/${document.body.id}`, bob.token).expect(200);
    expect(beforeRevoke.body.id).toBe(document.body.id);
    const revoked = await post(`/dispositions/${dispositionId}/revoke`, alice.token).expect(200);
    expect(revoked.body.success).toBe(true);
    const afterRevoke = await get(`/documents/${document.body.id}`, bob.token).expect(404);
    expect(afterRevoke.body.code).toBe('NOT_FOUND');
  });

  it('searches the recipient directory safely and rejects ineligible recipients', async () => {
    const { alice } = await createUsers();
    const carol = await createUser('carol');
    await prisma.user.update({
      where: { id: carol.id },
      data: { accountStatus: 'DISABLED' },
    });

    const found = await get('/users/directory?search=bo', alice.token).expect(200);
    expect(found.body.items.map((item: { username: string }) => item.username)).toContain('bob');
    expect(Object.keys(found.body.items[0]).sort()).toEqual(['id', 'username']);

    const selfOnly = await get('/users/directory?search=alice', alice.token).expect(200);
    expect(selfOnly.body.items).toEqual([]);

    const disabled = await get('/users/directory?search=carol', alice.token).expect(200);
    expect(disabled.body.items).toEqual([]);

    const tooShort = await get('/users/directory?search=a', alice.token).expect(400);
    expect(tooShort.body.code).toBe('VALIDATION_ERROR');

    await get('/users/directory?search=bob').expect(401);

    const document = await post('/documents', alice.token, validDocument).expect(201);
    const ineligible = await post('/dispositions', alice.token, {
      documentId: document.body.id,
      recipientUserIds: [carol.id],
      dispositionType: 'FORWARD',
    }).expect(404);
    expect(ineligible.body.code).toBe('NOT_FOUND');
  });

  it('keeps revoked dispositions revoked after restoring a deleted document', async () => {
    const { alice, bob } = await createUsers();
    const document = await post('/documents', alice.token, validDocument).expect(201);
    const created = await post('/dispositions', alice.token, {
      documentId: document.body.id,
      recipientUserIds: [bob.id],
      dispositionType: 'FORWARD',
    }).expect(201);
    const dispositionId = created.body[0].id;
    await get(`/documents/${document.body.id}`, bob.token).expect(200);

    await request(server)
      .delete(`${API}/documents/${document.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);

    const revoked = await prisma.disposition.findUnique({ where: { id: dispositionId } });
    expect(revoked?.revokedAt).not.toBeNull();
    const revokedAt = revoked?.revokedAt?.toISOString();

    const restored = await request(server)
      .post(`${API}/documents/${document.body.id}/restore`)
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(201);
    expect(restored.body.status).toBe('DRAFT');

    // The old disposition stays revoked and the recipient keeps no access.
    await get(`/documents/${document.body.id}`, bob.token).expect(404);
    const unchanged = await prisma.disposition.findUnique({ where: { id: dispositionId } });
    expect(unchanged).not.toBeNull();
    expect(unchanged?.revokedAt?.toISOString()).toBe(revokedAt);

    // Historical audit records are preserved.
    expect(
      await prisma.activityLog.count({
        where: { action: 'DOCUMENT_RESTORED', entityId: document.body.id },
      }),
    ).toBe(1);

    // A new disposition can be created after restoration.
    const again = await post('/dispositions', alice.token, {
      documentId: document.body.id,
      recipientUserIds: [bob.id],
      dispositionType: 'FORWARD',
    }).expect(201);
    expect(again.body[0].recipientId).toBe(bob.id);
    await get(`/documents/${document.body.id}`, bob.token).expect(200);
  });
});
