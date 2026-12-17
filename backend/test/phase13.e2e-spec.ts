import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { LoginThrottleService } from '../src/auth/services';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma';
import { GoogleDriveApi } from '../src/storage/google-drive.client';
import { FakeGoogleDriveApi } from './fake-google-drive';

const API = '/api/v1';
const password = 'Password1234';

async function resetDb(prisma: PrismaService) {
  await prisma.userPreference.deleteMany();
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

describe('Phase 13 dashboard & settings (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let throttle: LoginThrottleService;
  let server: ReturnType<INestApplication['getHttpServer']>;
  const fakeDrive = new FakeGoogleDriveApi();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleDriveApi)
      .useValue(fakeDrive)
      .compile();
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
    fakeDrive.reset();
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

  function post(path: string, token: string, body: object = {}) {
    return request(server)
      .post(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  function put(path: string, token: string, body: object = {}) {
    return request(server)
      .put(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  function patch(path: string, token: string, body: object = {}) {
    return request(server)
      .patch(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  const incoming = {
    documentType: 'INCOMING_LETTER',
    documentNumber: 'P13-IN-001',
    title: 'Surat Dashboard',
    subject: 'Uji dashboard',
    content: 'Isi surat',
  };

  async function createDocument(token: string, body: object = incoming) {
    const created = await post('/documents', token, body).expect(201);
    return created.body.id as string;
  }

  async function forward(token: string, documentId: string, recipientId: string) {
    return post('/dispositions', token, {
      documentId,
      recipientUserIds: [recipientId],
      dispositionType: 'FORWARD',
      instruction: 'Tindak lanjuti',
    }).expect(201);
  }

  async function connectDrive(adminToken: string) {
    const started = await post('/storage/google/connect', adminToken).expect(201);
    const state = new URL(started.body.url).searchParams.get('state');
    await request(server)
      .get(`${API}/storage/google/callback`)
      .query({ code: 'valid-code', state: state as string })
      .expect(302);
  }

  it('returns a personal dashboard scoped to readable documents', async () => {
    const admin = await createUser('p13admin', UserRole.ADMIN);
    const user = await createUser('p13user');

    await createDocument(admin.token, { ...incoming, title: 'Admin Only' });
    const userDoc = await createDocument(user.token, { ...incoming, title: 'User Secret' });
    await createDocument(user.token, {
      ...incoming,
      documentType: 'OUTGOING_LETTER',
      documentNumber: 'P13-OUT-001',
      title: 'Surat Keluar User',
    });
    await forward(user.token, userDoc, admin.id);

    const adminDash = await get('/dashboard', admin.token).expect(200);
    const adminTitles = adminDash.body.recentDocuments.map(
      (document: { title: string }) => document.title,
    );
    expect(adminTitles).toContain('Admin Only');
    expect(adminTitles).toContain('User Secret');
    expect(adminDash.body.summary.byType.INCOMING_LETTER).toBe(2);
    expect(adminDash.body.summary.byType.OUTGOING_LETTER).toBe(0);
    expect(adminDash.body.admin.users.total).toBe(2);
    expect(adminDash.body.admin.storage.files.active).toBe(0);

    const userDash = await get('/dashboard', user.token).expect(200);
    const userTitles = userDash.body.recentDocuments.map(
      (document: { title: string }) => document.title,
    );
    expect(userTitles).toContain('User Secret');
    expect(userTitles).not.toContain('Admin Only');
    expect(userDash.body.summary.total).toBe(2);
    expect(userDash.body.admin).toBeNull();
  });

  it('summarizes dispositions and pending received work', async () => {
    const owner = await createUser('p13owner');
    const recipient = await createUser('p13recipient');
    const documentId = await createDocument(owner.token);
    const forwarded = await forward(owner.token, documentId, recipient.id);

    const recipientDash = await get('/dashboard', recipient.token).expect(200);
    expect(recipientDash.body.dispositions.received.total).toBe(1);
    expect(recipientDash.body.dispositions.received.byStatus.PENDING).toBe(1);
    expect(recipientDash.body.dispositions.pendingReceived).toHaveLength(1);
    expect(recipientDash.body.dispositions.pendingReceived[0].document.title).toBe(
      'Surat Dashboard',
    );

    const ownerDash = await get('/dashboard', owner.token).expect(200);
    expect(ownerDash.body.dispositions.sent.total).toBe(1);

    await patch(`/dispositions/${forwarded.body[0].id}`, recipient.token, {
      status: 'IN_PROGRESS',
    }).expect(200);

    const updated = await get('/dashboard', recipient.token).expect(200);
    expect(updated.body.dispositions.received.byStatus.IN_PROGRESS).toBe(1);
    expect(updated.body.dispositions.pendingReceived).toHaveLength(0);
  });

  it('builds trend buckets for a requested date range and rejects invalid ranges', async () => {
    const user = await createUser('p13trends');
    const first = await createDocument(user.token, { ...incoming, title: 'Trend 1' });
    const second = await createDocument(user.token, { ...incoming, title: 'Trend 2' });
    const third = await createDocument(user.token, {
      ...incoming,
      documentType: 'OUTGOING_LETTER',
      title: 'Trend 3',
    });
    await prisma.document.update({
      where: { id: first },
      data: { createdAt: new Date('2026-02-01T08:00:00.000Z') },
    });
    await prisma.document.update({
      where: { id: second },
      data: { createdAt: new Date('2026-02-02T08:00:00.000Z') },
    });
    await prisma.document.update({
      where: { id: third },
      data: { createdAt: new Date('2026-02-02T12:00:00.000Z') },
    });

    const dashboard = await get(
      '/dashboard?from=2026-02-01&to=2026-02-03&granularity=day',
      user.token,
    ).expect(200);
    expect(dashboard.body.range.granularity).toBe('day');
    expect(dashboard.body.trends).toHaveLength(3);
    expect(dashboard.body.trends[0]).toMatchObject({ total: 1, incoming: 1 });
    expect(dashboard.body.trends[1]).toMatchObject({
      total: 2,
      incoming: 1,
      outgoing: 1,
    });

    const invalid = await get(
      '/dashboard?from=2026-02-03&to=2026-02-01',
      user.token,
    ).expect(400);
    expect(invalid.body.code).toBe('REPORT_INVALID_RANGE');
  });

  it('manages public branding and admin-only storage thresholds', async () => {
    const user = await createUser('p13branduser');
    const admin = await createUser('p13brandadmin', UserRole.ADMIN);

    const initial = await get('/settings/app').expect(200);
    expect(initial.body.appName).toBe('Humans');
    expect(initial.body.primaryColor).toBe('#059669');

    await put('/settings/app', user.token, { appName: 'Nope' }).expect(403);
    const updated = await put('/settings/app', admin.token, {
      appName: 'Arsip Nusantara',
      tagline: 'Arsip digital',
      primaryColor: '#123456',
    }).expect(200);
    expect(updated.body.appName).toBe('Arsip Nusantara');

    const publicSettings = await get('/settings/app').expect(200);
    expect(publicSettings.body).toMatchObject({
      appName: 'Arsip Nusantara',
      tagline: 'Arsip digital',
      primaryColor: '#123456',
    });

    await put('/settings/app', admin.token, { primaryColor: 'green' }).expect(400);

    await get('/settings/storage', user.token).expect(403);
    const storage = await get('/settings/storage', admin.token).expect(200);
    expect(storage.body).toMatchObject({ warning: 80, critical: 95 });
    expect(storage.body).toHaveProperty('lastSync');
    expect(JSON.stringify(storage.body)).not.toMatch(
      /accessToken|refreshToken|clientSecret|encrypted|oauthState/i,
    );
    await put('/settings/storage', user.token, { warning: 70 }).expect(403);
    await put('/settings/storage', admin.token, { warning: 70, critical: 90 }).expect(200);
    await put('/settings/storage', admin.token, { warning: 90, critical: 80 }).expect(400);

    const reserved = await put('/admin/settings/storage.thresholds', admin.token, {
      value: { warning: 1, critical: 2 },
    }).expect(409);
    expect(reserved.body.code).toBe('RESERVED_SETTING');
  });

  it('persists per-user preferences and enforces notification opt-out', async () => {
    const owner = await createUser('p13prefowner');
    const recipient = await createUser('p13prefrecipient');

    const defaults = await get('/settings/preferences', recipient.token).expect(200);
    expect(defaults.body).toMatchObject({
      theme: 'light',
      locale: 'id',
      inAppNotifications: true,
    });

    const updated = await put('/settings/preferences', recipient.token, {
      theme: 'dark',
      locale: 'en',
      density: 'compact',
      inAppNotifications: false,
    }).expect(200);
    expect(updated.body).toMatchObject({
      theme: 'dark',
      locale: 'en',
      density: 'compact',
    });

    const firstDoc = await createDocument(owner.token, { ...incoming, title: 'No Notif' });
    await forward(owner.token, firstDoc, recipient.id);
    let notifications = await get('/notifications', recipient.token).expect(200);
    expect(notifications.body.total).toBe(0);

    await put('/settings/preferences', recipient.token, {
      inAppNotifications: true,
      notifyDispositionReceived: true,
    }).expect(200);
    const secondDoc = await createDocument(owner.token, { ...incoming, title: 'With Notif' });
    await forward(owner.token, secondDoc, recipient.id);
    notifications = await get('/notifications', recipient.token).expect(200);
    expect(notifications.body.total).toBe(1);
    expect(notifications.body.items[0].notificationType).toBe('DISPOSITION_RECEIVED');
  });

  it('reports storage monitoring with thresholds, quota status, and last sync', async () => {
    const admin = await createUser('p13storage', UserRole.ADMIN);
    const user = await createUser('p13storageuser');
    await connectDrive(admin.token);

    const denied = await get('/storage/google/monitoring', user.token).expect(403);
    expect(denied.body.code).toBe('FORBIDDEN');

    const documentId = await createDocument(admin.token);
    await request(server)
      .post(`${API}/documents/${documentId}/files`)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach('file', Buffer.from('hello phase 13'), 'phase13.txt')
      .expect(201);

    fakeDrive.setQuota({ limit: '1000', usage: '850' });
    const warning = await get('/storage/google/monitoring', admin.token).expect(200);
    expect(warning.body.connected).toBe(true);
    expect(warning.body.thresholds).toMatchObject({ warning: 80, critical: 95 });
    expect(warning.body.usage).toMatchObject({
      remainingBytes: '150',
      usedPercent: 85,
      status: 'WARNING',
    });
    expect(warning.body.files.count).toBe(1);
    expect(warning.body.lastSync).toBeNull();

    await put('/settings/storage', admin.token, { warning: 90, critical: 95 }).expect(200);
    const ok = await get('/storage/google/monitoring', admin.token).expect(200);
    expect(ok.body.usage.status).toBe('OK');

    await post('/storage/google/sync', admin.token).expect(200);
    const synced = await get('/storage/google/monitoring', admin.token).expect(200);
    expect(synced.body.lastSync).toBeTruthy();
    expect(synced.body.lastSync.compared).toBe(1);
  });
});
