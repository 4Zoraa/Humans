import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OrganizationProfileType, UserRole } from '@prisma/client';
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

describe('Phase 8 document editor & templates (e2e)', () => {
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

  const validDocument = {
    documentType: 'INCOMING_LETTER',
    documentNumber: '001/PHASE8/2026',
    title: 'Quarterly report',
    subject: 'Q4 summary',
    content: 'CONFIDENTIAL BODY',
    senderName: 'Sender Ltd',
    recipientName: 'Recipient Inc',
    documentDate: '2026-01-15',
    receivedDate: '2026-01-16',
  };

  describe('template documentType (Phase 8)', () => {
    it('creates, filters and updates a personal template with documentType', async () => {
      const { alice } = await createUsers();

      const created = await post('/templates', alice.token, {
        ...validTemplate,
        documentType: 'OUTGOING_LETTER',
      }).expect(201);
      expect(created.body.documentType).toBe('OUTGOING_LETTER');

      const filtered = await get('/templates?documentType=OUTGOING_LETTER', alice.token).expect(200);
      expect(filtered.body.items.map((i: { id: string }) => i.id)).toContain(created.body.id);

      const otherType = await get('/templates?documentType=INCOMING_LETTER', alice.token).expect(200);
      expect(otherType.body.items.map((i: { id: string }) => i.id)).not.toContain(
        created.body.id,
      );

      const searched = await get('/templates?search=My', alice.token).expect(200);
      expect(searched.body.items.map((i: { id: string }) => i.id)).toContain(created.body.id);

      const updated = await patch(`/templates/${created.body.id}`, alice.token, {
        documentType: 'REPORT',
      }).expect(200);
      expect(updated.body.documentType).toBe('REPORT');

      const bad = await post('/templates', alice.token, {
        ...validTemplate,
        documentType: 'NOT_A_TYPE',
      }).expect(400);
      expect(bad.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('organization profiles mutations (Phase 8)', () => {
    it('creates and deletes a personal organization profile', async () => {
      const { alice } = await createUsers();

      const created = await post('/organization-profiles', alice.token, {
        organizationName: 'PT Example',
      }).expect(201);
      expect(created.body.profileType).toBe('PERSONAL');
      expect(created.body.ownerId).toBe(alice.id);

      const list = await get('/organization-profiles', alice.token).expect(200);
      expect(list.body.items.map((i: { id: string }) => i.id)).toContain(created.body.id);

      const removed = await del(`/organization-profiles/${created.body.id}`, alice.token).expect(200);
      expect(removed.body.success).toBe(true);

      await get(`/organization-profiles/${created.body.id}`, alice.token).expect(404);
      const afterDelete = await get('/organization-profiles', alice.token).expect(200);
      expect(afterDelete.body.items.map((i: { id: string }) => i.id)).not.toContain(
        created.body.id,
      );
    });

    it('clears optional fields with null and preserves omitted fields', async () => {
      const { alice } = await createUsers();
      const created = await post('/organization-profiles', alice.token, {
        organizationName: 'PT Example',
        address: 'Jl. Lama 1',
        phone: '021-123',
        email: 'org@example.com',
      }).expect(201);

      const cleared = await patch(
        `/organization-profiles/${created.body.id}`,
        alice.token,
        { address: null },
      ).expect(200);
      expect(cleared.body.address).toBeNull();
      expect(cleared.body.phone).toBe('021-123');
      expect(cleared.body.email).toBe('org@example.com');

      const updated = await patch(
        `/organization-profiles/${created.body.id}`,
        alice.token,
        { phone: '021-999' },
      ).expect(200);
      expect(updated.body.phone).toBe('021-999');
      expect(updated.body.email).toBe('org@example.com');

      const invalid = await patch(
        `/organization-profiles/${created.body.id}`,
        alice.token,
        { email: 'not-an-email' },
      ).expect(400);
      expect(invalid.body.code).toBe('VALIDATION_ERROR');
    });

    it('requires organizationName for personal profiles', async () => {      const { alice } = await createUsers();
      const missing = await post('/organization-profiles', alice.token, {
        address: 'Somewhere',
      }).expect(400);
      expect(missing.body.code).toBe('VALIDATION_ERROR');
    });

    it('lets admins manage the main organization profile but not personal ones', async () => {
      const { alice, admin } = await createUsers();
      await prisma.organizationProfile.create({
        data: {
          ownerId: null,
          profileType: OrganizationProfileType.MAIN,
          mainProfileKey: 'MAIN',
          organizationName: 'Main Organization',
        },
      });
      const main = await get('/organization-profiles/main', alice.token).expect(200);
      expect(main.body.profileType).toBe('MAIN');

      const userUpdate = await patch(
        `/organization-profiles/${main.body.id}`,
        alice.token,
        { organizationName: 'No Access' },
      ).expect(403);
      expect(userUpdate.body.code).toBe('FORBIDDEN');

      const adminUpdate = await patch(
        `/organization-profiles/${main.body.id}`,
        admin.token,
        { organizationName: 'Admin Managed Org' },
      ).expect(200);
      expect(adminUpdate.body.organizationName).toBe('Admin Managed Org');

      const adminDelete = await del(`/organization-profiles/${main.body.id}`, admin.token).expect(403);
      expect(adminDelete.body.code).toBe('FORBIDDEN');
    });

    it('lets an admin provision the MAIN profile exactly once', async () => {
      const { alice, admin } = await createUsers();

      const forbidden = await post('/organization-profiles/main', alice.token, {
        organizationName: 'Not Allowed',
      }).expect(403);
      expect(forbidden.body.code).toBe('FORBIDDEN');

      const created = await post('/organization-profiles/main', admin.token, {
        organizationName: 'Main Organization',
        address: 'Jl. Utama 1',
      }).expect(201);
      expect(created.body.profileType).toBe('MAIN');
      expect(created.body.ownerId).toBeNull();
      expect(created.body.organizationName).toBe('Main Organization');

      const second = await post('/organization-profiles/main', admin.token, {
        organizationName: 'Override Attempt',
      }).expect(409);
      expect(second.body.code).toBe('MAIN_PROFILE_EXISTS');

      const main = await get('/organization-profiles/main', alice.token).expect(200);
      expect(main.body.id).toBe(created.body.id);
      expect(main.body.organizationName).toBe('Main Organization');
      expect(main.body.address).toBe('Jl. Utama 1');
    });
  });

  describe('global revisions listing (Phase 8)', () => {
    it('lists only the current user owned document revisions', async () => {
      const { alice, bob } = await createUsers();
      const aliceDoc = await post('/documents', alice.token, validDocument).expect(201);
      const bobDoc = await post('/documents', bob.token, validDocument).expect(201);
      await patch(`/documents/${aliceDoc.body.id}`, alice.token, { content: 'FIRST BODY' }).expect(200);
      await patch(`/documents/${bobDoc.body.id}`, bob.token, { content: 'FIRST BODY' }).expect(200);

      const list = await get('/revisions', alice.token).expect(200);
      expect(list.body.items.length).toBeGreaterThan(0);
      expect(list.body.items.map((i: { documentId: string }) => i.documentId)).toContain(
        aliceDoc.body.id,
      );
      expect(list.body.items.map((i: { documentId: string }) => i.documentId)).not.toContain(
        bobDoc.body.id,
      );
      expect(list.body.items[0].documentTitle).toBeTruthy();
      expect(list.body.items[0].editorUsername).toBeTruthy();

      const bobList = await get('/revisions', bob.token).expect(200);
      expect(bobList.body.items.length).toBeGreaterThan(0);
      expect(bobList.body.items.map((i: { documentId: string }) => i.documentId)).toContain(
        bobDoc.body.id,
      );

      const detail = await get(`/revisions/${list.body.items[0].id}`, alice.token).expect(200);
      expect(detail.body.contentSnapshot).toBe('FIRST BODY');
      expect(detail.body.documentId).toBe(aliceDoc.body.id);

      const filtered = await get(
        `/revisions?documentId=${bobDoc.body.id}`,
        bob.token,
      ).expect(200);
      expect(filtered.body.items.length).toBeGreaterThan(0);

      const invalidId = await get('/revisions/not-a-revision-id', alice.token).expect(404);
      expect(invalidId.body.code).toBe('NOT_FOUND');
    });

    it('rejects unauthenticated revision listing', async () => {
      await get('/revisions').expect(401);
    });
  });
});