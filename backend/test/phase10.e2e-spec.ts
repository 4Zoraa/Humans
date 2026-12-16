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

describe('Phase 10 notifications (e2e)', () => {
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
  function patch(path: string, token: string, body: object = {}) {
    return request(server).patch(`${API}${path}`).set('Authorization', `Bearer ${token}`).send(body);
  }
  const validDocument = {
    documentType: 'INCOMING_LETTER', documentNumber: '001/PHASE10/2026', title: 'Phase 10 Doc',
    subject: 'Notice', content: 'Hello', senderName: 'Sender', recipientName: 'Recipient',
    documentDate: '2026-01-15', receivedDate: '2026-01-16',
  };

  it('requires authentication for notifications', async () => {
    await get('/notifications').expect(401);
  });

  it('creates notifications on disposition received and status update, supports filtering/pagination/read flows, and enforces ownership', async () => {
    const owner = await createUser('p10owner');
    const recipient = await createUser('p10recipient');
    const outsider = await createUser('p10outsider');

    const doc = await post('/documents', owner.token, validDocument).expect(201);
    const createRes = await post('/dispositions', owner.token, { documentId: doc.body.id, recipientUserIds: [recipient.id], dispositionType: 'FORWARD', instruction: 'Mohon tindak lanjut' }).expect(201);
    const dispositionId = createRes.body[0].id as string;

    const recList = await get('/notifications?unread=true&type=DISPOSITION_RECEIVED', recipient.token).expect(200);
    expect(recList.body.total).toBe(1);
    expect(recList.body.items[0].relatedDocumentId).toBe(doc.body.id);
    expect(recList.body.items[0].readAt).toBeNull();
    const notificationId = recList.body.items[0].id as string;

    const paged = await get('/notifications?page=1&limit=1', recipient.token).expect(200);
    expect(paged.body.page).toBe(1);
    expect(paged.body.limit).toBe(1);
    expect(Array.isArray(paged.body.items)).toBe(true);

    const readRes = await patch(`/notifications/${notificationId}/read`, recipient.token).expect(200);
    expect(readRes.body.readAt).not.toBeNull();

    const unreadAfter = await get('/notifications?unread=true', recipient.token).expect(200);
    expect(unreadAfter.body.total).toBe(0);

    await patch(`/notifications/${notificationId}/read`, outsider.token).expect(404);

    await patch(`/dispositions/${dispositionId}`, recipient.token, { status: 'IN_PROGRESS' }).expect(200);
    const ownerNotifs = await get('/notifications?type=DISPOSITION_UPDATED&unread=true', owner.token).expect(200);
    expect(ownerNotifs.body.total).toBe(1);
    expect(ownerNotifs.body.items[0].relatedDocumentId).toBe(doc.body.id);

    const markAll = await post('/notifications/read-all', owner.token).expect(200);
    expect(markAll.body.updated).toBeGreaterThanOrEqual(1);
    const ownerUnread = await get('/notifications?unread=true', owner.token).expect(200);
    expect(ownerUnread.body.total).toBe(0);
  });

  it('does not leak notifications or document access across users', async () => {
    const owner = await createUser('p10bowner');
    const recipient = await createUser('p10brecipient');
    const outsider = await createUser('p10boutsider');
    const doc = await post('/documents', owner.token, { ...validDocument, documentNumber: '002/PHASE10/2026', title: 'Secret Doc' }).expect(201);
    await post('/dispositions', owner.token, { documentId: doc.body.id, recipientUserIds: [recipient.id], dispositionType: 'FORWARD', instruction: 'Rahasia' }).expect(201);

    const outsiderNotifs = await get('/notifications', outsider.token).expect(200);
    expect(outsiderNotifs.body.total).toBe(0);
    await get(`/documents/${doc.body.id}`, outsider.token).expect(404);
    await get(`/documents/${doc.body.id}`, recipient.token).expect(200);
  });
});
