import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AccountStatus, UserRole } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { LoginThrottleService } from '../src/auth/services';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma';

const API = '/api/v1';
const password = 'Password1234';
const DAY_MS = 24 * 60 * 60 * 1000;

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
  await prisma.googleDriveConnection.deleteMany();
  await prisma.session.deleteMany();
  await prisma.systemSetting.deleteMany();
  await prisma.user.deleteMany();
}

describe('Phase 11 retention & account management (e2e)', () => {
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
  function get(path: string, token?: string) {
    const req = request(server).get(`${API}${path}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  }
  function post(path: string, token?: string, body: object = {}) {
    const req = request(server).post(`${API}${path}`).send(body);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  }
  function patch(path: string, token: string, body: object = {}) {
    return request(server).patch(`${API}${path}`).set('Authorization', `Bearer ${token}`).send(body);
  }
  function del(path: string, token: string) {
    return request(server).delete(`${API}${path}`).set('Authorization', `Bearer ${token}`);
  }
  const validDocument = {
    documentType: 'INCOMING_LETTER',
    documentNumber: '001/PHASE11/2026',
    title: 'Phase 11 Doc',
    subject: 'Retention',
    content: 'Hello',
    senderName: 'Sender',
    recipientName: 'Recipient',
    documentDate: '2026-01-15',
    receivedDate: '2026-01-16',
  };

  it('exposes recycle-bin expiry metadata, blocks outsiders, and supports restore', async () => {
    const owner = await createUser('p11owner');
    const outsider = await createUser('p11outsider');

    const doc = await post('/documents', owner.token, validDocument).expect(201);
    const removed = await del(`/documents/${doc.body.id}`, owner.token).expect(200);
    expect(removed.body.expiresAt).toBeTruthy();
    expect(removed.body.retentionDays).toBe(30);

    const list = await get('/documents/deleted', owner.token).expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.retentionDays).toBe(30);
    const item = list.body.items[0];
    expect(item.id).toBe(doc.body.id);
    expect(item.expiresAt).toBeTruthy();
    expect(typeof item.daysRemaining).toBe('number');
    expect(item.daysRemaining).toBeGreaterThanOrEqual(29);
    expect(item.daysRemaining).toBeLessThanOrEqual(30);

    const outsiderList = await get('/documents/deleted', outsider.token).expect(200);
    expect(outsiderList.body.total).toBe(0);
    await post(`/documents/${doc.body.id}/restore`, outsider.token).expect(404);

    const restored = await post(`/documents/${doc.body.id}/restore`, owner.token).expect(201);
    expect(restored.body.id).toBe(doc.body.id);
    expect(restored.body.deletedAt).toBeNull();
    const afterRestore = await get('/documents/deleted', owner.token).expect(200);
    expect(afterRestore.body.total).toBe(0);
    await get(`/documents/${doc.body.id}`, owner.token).expect(200);
  });

  it('purges expired documents and related rows while keeping non-expired ones', async () => {
    const admin = await createUser('p11admin', UserRole.ADMIN);
    const owner = await createUser('p11docowner');
    const recipient = await createUser('p11docrecipient');

    const oldDoc = await post('/documents', owner.token, validDocument).expect(201);
    await post('/dispositions', owner.token, {
      documentId: oldDoc.body.id,
      recipientUserIds: [recipient.id],
      dispositionType: 'FORWARD',
      instruction: 'Tindak lanjut',
    }).expect(201);
    await del(`/documents/${oldDoc.body.id}`, owner.token).expect(200);
    await prisma.document.update({
      where: { id: oldDoc.body.id },
      data: { deletedAt: new Date(Date.now() - 31 * DAY_MS) },
    });

    const recentDoc = await post('/documents', owner.token, {
      ...validDocument,
      documentNumber: '002/PHASE11/2026',
      title: 'Recently Deleted',
    }).expect(201);
    await del(`/documents/${recentDoc.body.id}`, owner.token).expect(200);

    const run = await post('/admin/retention/purge', admin.token).expect(200);
    expect(run.body.documents.purged).toBe(1);
    expect(run.body.documents.dispositions).toBeGreaterThanOrEqual(1);
    expect(run.body.documents.notifications).toBeGreaterThanOrEqual(1);

    await get(`/documents/${oldDoc.body.id}`, owner.token).expect(404);
    expect(await prisma.document.findUnique({ where: { id: oldDoc.body.id } })).toBeNull();
    expect(await prisma.disposition.count({ where: { documentId: oldDoc.body.id } })).toBe(0);
    expect(await prisma.notification.count({ where: { relatedDocumentId: oldDoc.body.id } })).toBe(0);

    expect(await prisma.document.findUnique({ where: { id: recentDoc.body.id } })).not.toBeNull();
    const second = await post('/admin/retention/purge', admin.token).expect(200);
    expect(second.body.documents.purged).toBe(0);
  });

  it('restricts retention endpoints to admins and reports configuration', async () => {
    const admin = await createUser('p11retadmin', UserRole.ADMIN);
    const regular = await createUser('p11retuser');

    await post('/admin/retention/purge').expect(401);
    await get('/admin/retention/status').expect(401);
    await post('/admin/retention/purge', regular.token).expect(403);
    await get('/admin/retention/status', regular.token).expect(403);

    const status = await get('/admin/retention/status', admin.token).expect(200);
    expect(status.body.schedulerEnabled).toBe(false);
    expect(status.body.documentRetentionDays).toBe(30);
    expect(status.body.accountRetentionDays).toBe(30);
  });

  it('supports admin user listing, status changes, deletion, activity, and account purge', async () => {
    const admin = await createUser('p11sysadmin', UserRole.ADMIN);
    const user = await createUser('p11member');
    const doomed = await createUser('p11doomed');

    const doomedDoc = await post('/documents', doomed.token, {
      ...validDocument,
      documentNumber: '003/PHASE11/2026',
      title: 'Doomed Doc',
    }).expect(201);

    const list = await get('/admin/users?search=p11member&role=USER', admin.token).expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].username).toBe('p11member');

    const disabled = await patch(`/admin/users/${user.id}/status`, admin.token, {
      status: 'DISABLED',
    }).expect(200);
    expect(disabled.body.accountStatus).toBe('DISABLED');
    await get('/auth/me', user.token).expect(401);

    const selfChange = await patch(`/admin/users/${admin.id}/status`, admin.token, {
      status: 'DISABLED',
    }).expect(409);
    expect(selfChange.body.code).toBe('CANNOT_MODIFY_SELF');
    const selfDelete = await del(`/admin/users/${admin.id}`, admin.token).expect(409);
    expect(selfDelete.body.code).toBe('CANNOT_MODIFY_SELF');

    const deleted = await del(`/admin/users/${doomed.id}`, admin.token).expect(200);
    expect(deleted.body.accountStatus).toBe('DELETED');
    expect(deleted.body.retentionDays).toBe(30);
    expect(deleted.body.documentsRetained).toBe(1);
    const retention = await get('/admin/retention/status', admin.token).expect(200);
    expect(deleted.body.retentionDays).toBe(retention.body.accountRetentionDays);

    const account = await prisma.user.findUnique({ where: { id: doomed.id } });
    expect(account?.accountStatus).toBe(AccountStatus.DELETED);
    expect(account?.deletedAt).not.toBeNull();
    await get('/auth/me', doomed.token).expect(401);

    const activity = await get(`/admin/users/${doomed.id}/activity`, admin.token).expect(200);
    expect(activity.body.total).toBeGreaterThanOrEqual(1);
    const actions = activity.body.items.map((entry: { action: string }) => entry.action);
    expect(actions).toContain('ACCOUNT_SOFT_DELETED');

    const userActivity = await get(`/admin/users/${user.id}/activity`, admin.token).expect(200);
    const userActions = userActivity.body.items.map((entry: { action: string }) => entry.action);
    expect(userActions).toContain('ACCOUNT_DISABLED');

    await prisma.user.update({
      where: { id: doomed.id },
      data: { deletedAt: new Date(Date.now() - 31 * DAY_MS) },
    });
    const run = await post('/admin/retention/purge', admin.token).expect(200);
    expect(run.body.accounts.purged).toBe(1);
    expect(run.body.accounts.documents).toBe(1);

    expect(await prisma.user.findUnique({ where: { id: doomed.id } })).toBeNull();
    expect(await prisma.document.findUnique({ where: { id: doomedDoc.body.id } })).toBeNull();
    const purgeLog = await prisma.activityLog.findFirst({
      where: { action: 'ACCOUNT_PURGED', entityId: doomed.id },
    });
    expect(purgeLog).not.toBeNull();
    expect(purgeLog?.actorId).toBeNull();
  });
});
