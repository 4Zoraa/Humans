import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JobStatus, NotificationType, Prisma, UserRole } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { LoginThrottleService } from '../src/auth/services';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma';

const API = '/api/v1';
const password = 'Password1234';

async function resetDb(prisma: PrismaService) {
  await prisma.userPreference.deleteMany();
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

function importRow(overrides: Record<string, unknown> = {}) {
  return {
    rowNumber: 2,
    documentType: 'INCOMING_LETTER',
    documentNumber: null,
    title: 'Imported letter',
    subject: null,
    description: null,
    content: null,
    senderName: null,
    recipientName: null,
    documentDate: null,
    receivedDate: null,
    status: 'ACTIVE',
    ...overrides,
  };
}

function importMetadata(rows: Record<string, unknown>[]): Prisma.InputJsonValue {
  return {
    totalRows: rows.length,
    validRows: rows.length,
    duplicateRows: 0,
    errorRows: 0,
    rows,
    preview: [],
  } as unknown as Prisma.InputJsonValue;
}

describe('Phase 14 integrity: job claiming and dispositions (e2e)', () => {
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

  async function createUsers() {
    const alice = await createUser('alice');
    const bob = await createUser('bob');
    const carol = await createUser('carol');
    return { alice, bob, carol };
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

  const validDocument = {
    documentType: 'INCOMING_LETTER',
    documentNumber: '001/P14/2026',
    title: 'Quarterly report',
    subject: 'Q4 summary',
    content: 'BODY',
    senderName: 'Sender Ltd',
    recipientName: 'Recipient Inc',
    documentDate: '2026-01-15',
    receivedDate: '2026-01-16',
  };

  async function createDocument(ownerToken: string): Promise<string> {
    const document = await post('/documents', ownerToken, validDocument).expect(201);
    return document.body.id as string;
  }

  describe('import job claiming', () => {
    it('processes a job exactly once under concurrent commits', async () => {
      const { alice } = await createUsers();
      const job = await prisma.importJob.create({
        data: {
          ownerId: alice.id,
          status: JobStatus.PENDING,
          filename: 'concurrent.xlsx',
          resultMetadata: importMetadata([
            importRow({ documentNumber: 'C-1', title: 'Concurrent one' }),
            importRow({ documentNumber: 'C-2', title: 'Concurrent two' }),
          ]),
        },
      });

      const [first, second] = await Promise.all([
        post(`/import-jobs/${job.id}/commit`, alice.token, {}),
        post(`/import-jobs/${job.id}/commit`, alice.token, {}),
      ]);

      expect([first.status, second.status].sort()).toEqual([201, 409]);
      const winner = first.status === 201 ? first : second;
      expect(winner.body.success).toBe(true);
      expect(winner.body.imported).toBe(2);

      const stored = await prisma.importJob.findUnique({ where: { id: job.id } });
      expect(stored?.status).toBe(JobStatus.COMPLETED);

      expect(await prisma.document.count({ where: { ownerId: alice.id } })).toBe(2);
      expect(
        await prisma.activityLog.count({
          where: { action: 'IMPORT_JOB_COMMITTED', entityId: job.id },
        }),
      ).toBe(1);
    });

    it('rejects jobs that are already processing or completed', async () => {
      const { alice } = await createUsers();
      const processing = await prisma.importJob.create({
        data: { ownerId: alice.id, status: JobStatus.PROCESSING, filename: 'p.xlsx' },
      });
      const completed = await prisma.importJob.create({
        data: { ownerId: alice.id, status: JobStatus.COMPLETED, filename: 'c.xlsx' },
      });

      for (const job of [processing, completed]) {
        const response = await post(`/import-jobs/${job.id}/commit`, alice.token, {});
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('IMPORT_ALREADY_COMMITTED');
      }
    });

    it('rolls back documents and marks FAILED when processing fails', async () => {
      const { alice } = await createUsers();
      const job = await prisma.importJob.create({
        data: {
          ownerId: alice.id,
          status: JobStatus.PENDING,
          filename: 'failing.xlsx',
          resultMetadata: importMetadata([
            importRow({ documentNumber: 'F-1', title: 'Valid row' }),
            importRow({ documentNumber: 'F-2', title: 'X'.repeat(300) }),
          ]),
        },
      });

      const response = await post(`/import-jobs/${job.id}/commit`, alice.token, {});
      expect(response.status).toBe(500);

      const stored = await prisma.importJob.findUnique({ where: { id: job.id } });
      expect(stored?.status).toBe(JobStatus.FAILED);
      expect(stored?.completedAt).toBeTruthy();
      expect((stored?.resultMetadata as { error?: string })?.error).toBeTruthy();

      expect(await prisma.document.count({ where: { ownerId: alice.id } })).toBe(0);
      expect(
        await prisma.activityLog.count({ where: { action: 'IMPORT_JOB_COMMITTED' } }),
      ).toBe(0);
    });
  });

  describe('disposition integrity', () => {
    it('deduplicates recipients and keeps audit and notifications consistent', async () => {
      const { alice, bob } = await createUsers();
      const documentId = await createDocument(alice.token);

      const created = await post('/dispositions', alice.token, {
        documentId,
        recipientUserIds: [bob.id, bob.id, bob.id],
        dispositionType: 'FORWARD',
        instruction: 'Please review',
      }).expect(201);

      expect(created.body).toHaveLength(1);
      expect(await prisma.disposition.count({ where: { documentId } })).toBe(1);
      expect(
        await prisma.notification.count({
          where: { recipientId: bob.id, notificationType: NotificationType.DISPOSITION_RECEIVED },
        }),
      ).toBe(1);
      expect(
        await prisma.activityLog.count({ where: { action: 'DISPOSITION_CREATED' } }),
      ).toBe(1);
    });

    it('creates no partial dispositions when a recipient is invalid', async () => {
      const { alice, bob } = await createUsers();
      const documentId = await createDocument(alice.token);

      const response = await post('/dispositions', alice.token, {
        documentId,
        recipientUserIds: [bob.id, '00000000-0000-0000-0000-000000009999'],
        dispositionType: 'FORWARD',
      });

      expect(response.status).toBe(404);
      expect(await prisma.disposition.count({ where: { documentId } })).toBe(0);
      expect(await prisma.notification.count()).toBe(0);
      expect(
        await prisma.activityLog.count({ where: { action: 'DISPOSITION_CREATED' } }),
      ).toBe(0);
    });

    it('keeps status update and revoke side effects atomic', async () => {
      const { alice, bob } = await createUsers();
      const documentId = await createDocument(alice.token);
      const created = await post('/dispositions', alice.token, {
        documentId,
        recipientUserIds: [bob.id],
        dispositionType: 'FORWARD',
      }).expect(201);
      const dispositionId = created.body[0].id as string;

      const inProgress = await patch(`/dispositions/${dispositionId}`, bob.token, {
        status: 'IN_PROGRESS',
      }).expect(200);
      expect(inProgress.body.status).toBe('IN_PROGRESS');
      expect(
        await prisma.activityLog.count({ where: { action: 'DISPOSITION_UPDATED' } }),
      ).toBe(1);
      expect(
        await prisma.notification.count({
          where: {
            recipientId: alice.id,
            notificationType: NotificationType.DISPOSITION_UPDATED,
          },
        }),
      ).toBe(1);

      const revoked = await post(`/dispositions/${dispositionId}/revoke`, alice.token).expect(200);
      expect(revoked.body.success).toBe(true);
      expect(revoked.body.revokedAt).toBeTruthy();
      expect(
        await prisma.activityLog.count({ where: { action: 'DISPOSITION_REVOKED' } }),
      ).toBe(1);
      expect(
        await prisma.notification.count({
          where: {
            recipientId: bob.id,
            notificationType: NotificationType.DISPOSITION_UPDATED,
          },
        }),
      ).toBe(1);

      const again = await post(`/dispositions/${dispositionId}/revoke`, alice.token).expect(200);
      expect(again.body.revokedAt).toBe(revoked.body.revokedAt);
      expect(
        await prisma.activityLog.count({ where: { action: 'DISPOSITION_REVOKED' } }),
      ).toBe(1);
    });

    it('applies only one of two concurrent status transitions', async () => {
      const { alice, bob } = await createUsers();
      const documentId = await createDocument(alice.token);
      const created = await post('/dispositions', alice.token, {
        documentId,
        recipientUserIds: [bob.id],
        dispositionType: 'FORWARD',
      }).expect(201);
      const dispositionId = created.body[0].id as string;

      const [first, second] = await Promise.all([
        patch(`/dispositions/${dispositionId}`, bob.token, { status: 'IN_PROGRESS' }),
        patch(`/dispositions/${dispositionId}`, bob.token, { status: 'IN_PROGRESS' }),
      ]);

      expect([first.status, second.status].sort()).toEqual([200, 400]);
      const stored = await prisma.disposition.findUnique({ where: { id: dispositionId } });
      expect(stored?.status).toBe('IN_PROGRESS');
      expect(
        await prisma.activityLog.count({ where: { action: 'DISPOSITION_UPDATED' } }),
      ).toBe(1);
    });

    it('preserves authorization and ownership rules', async () => {
      const { alice, bob, carol } = await createUsers();
      const documentId = await createDocument(alice.token);
      const created = await post('/dispositions', alice.token, {
        documentId,
        recipientUserIds: [bob.id],
        dispositionType: 'FORWARD',
      }).expect(201);
      const dispositionId = created.body[0].id as string;

      const foreignDocument = await post('/documents', bob.token, validDocument).expect(201);
      const foreignCreate = await post('/dispositions', alice.token, {
        documentId: foreignDocument.body.id,
        recipientUserIds: [bob.id],
        dispositionType: 'FORWARD',
      });
      expect(foreignCreate.status).toBe(404);

      const senderStatus = await patch(`/dispositions/${dispositionId}`, alice.token, {
        status: 'COMPLETED',
      });
      expect(senderStatus.status).toBe(403);

      const recipientRevoke = await post(
        `/dispositions/${dispositionId}/revoke`,
        bob.token,
      );
      expect(recipientRevoke.status).toBe(404);

      const outsiderUpdate = await patch(`/dispositions/${dispositionId}`, carol.token, {
        status: 'COMPLETED',
      });
      expect(outsiderUpdate.status).toBe(404);

      const outsiderGet = await get(`/dispositions/${dispositionId}`, carol.token);
      expect(outsiderGet.status).toBe(404);
    });

    it('still lets the owner read the disposition list after deduplication', async () => {
      const { alice, bob } = await createUsers();
      const documentId = await createDocument(alice.token);
      await post('/dispositions', alice.token, {
        documentId,
        recipientUserIds: [bob.id, bob.id],
        dispositionType: 'FORWARD',
      }).expect(201);

      const aliceList = await get('/dispositions', alice.token).expect(200);
      expect(aliceList.body.total).toBe(1);
      const bobList = await get('/dispositions', bob.token).expect(200);
      expect(bobList.body.total).toBe(1);
    });
  });
});
