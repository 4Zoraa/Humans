import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentType, FileUploadStatus, UserRole } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { LoginThrottleService } from '../src/auth/services';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma';
import { GoogleDriveApi, DriveApiError } from '../src/storage/google-drive.client';
import { decryptToken } from '../src/storage/token-crypto.util';
import { FakeGoogleDriveApi } from './fake-google-drive';

const API = '/api/v1';
const password = 'Password1234';
const ENCRYPTION_KEY = 'test_token_encryption_key_32_bytes_long';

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

describe('Google Drive integration (Phase 7 e2e)', () => {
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

  function post(path: string, token?: string, body: object = {}) {
    const req = request(server).post(`${API}${path}`).send(body);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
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

  const validDocument = {
    documentType: DocumentType.INCOMING_LETTER,
    title: 'Drive attachment document',
    content: 'Body',
  };

  async function createDocument(token: string) {
    const created = await post('/documents', token, validDocument).expect(201);
    return created.body.id as string;
  }

  /** Runs the full OAuth dance: beginConnect -> browser callback. */
  async function connectDrive(adminToken: string, code = 'valid-code') {
    const started = await post('/storage/google/connect', adminToken).expect(201);
    const state = new URL(started.body.url).searchParams.get('state');
    expect(state).toBeTruthy();
    const callback = await request(server)
      .get(`${API}/storage/google/callback`)
      .query({ code, state: state as string })
      .expect(302);
    return { state: state as string, location: callback.headers.location as string };
  }

  function uploadFile(documentId: string, token: string, content = 'hello world', name = 'laporan.txt') {
    return request(server)
      .post(`${API}/documents/${documentId}/files`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from(content), name);
  }

  describe('connection status and OAuth flow', () => {
    it('requires authentication for all storage routes', async () => {
      await get('/storage/google/status').expect(401);
      await get('/storage/google/quota').expect(401);
      await post('/storage/google/connect').expect(401);
      await post('/storage/google/disconnect').expect(401);
      await post('/storage/google/sync').expect(401);
    });

    it('reports an unconfigured-but-safe status before connecting', async () => {
      const { admin } = await createUsers();
      const status = await get('/storage/google/status', admin.token).expect(200);
      expect(status.body).toEqual({
        configured: true,
        connected: false,
        connectedEmail: null,
        folderId: null,
        connectedAt: null,
      });
    });

    it('allows only ADMIN to start the OAuth flow', async () => {
      const { alice, admin } = await createUsers();
      const denied = await post('/storage/google/connect', alice.token).expect(403);
      expect(denied.body.code).toBe('FORBIDDEN');

      const started = await post('/storage/google/connect', admin.token).expect(201);
      expect(started.body.url).toContain('accounts.google.com/o/oauth2');
      expect(fakeDrive.lastAuthUrlState).toBeTruthy();
    });

    it('completes the callback, encrypts tokens at rest, and audits the link', async () => {
      const { admin } = await createUsers();
      const { location } = await connectDrive(admin.token);
      expect(location).toContain('drive=connected');

      const status = await get('/storage/google/status', admin.token).expect(200);
      expect(status.body.connected).toBe(true);
      expect(status.body.connectedEmail).toBe('manager@example.com');
      expect(status.body.folderId).toBe('fake-folder-1');

      const row = await prisma.googleDriveConnection.findFirst();
      expect(row).toBeTruthy();
      expect(row?.encryptedRefreshToken).not.toContain('fake-refresh-token');
      expect(row?.encryptedAccessToken).not.toContain('fake-access-token');
      expect(decryptToken(row?.encryptedRefreshToken ?? '', ENCRYPTION_KEY)).toBe(
        'fake-refresh-token',
      );
      expect(decryptToken(row?.encryptedAccessToken ?? '', ENCRYPTION_KEY)).toBe(
        'fake-access-token',
      );
      expect(row?.oauthState).toBeNull();

      const audit = await prisma.activityLog.findFirst({
        where: { action: 'DRIVE_CONNECTED' },
      });
      expect(audit).toBeTruthy();
      expect(audit?.entityId).toBe(row?.id);
      expect(JSON.stringify(audit?.metadata ?? {})).not.toContain('fake-refresh-token');
    });

    it('rejects callbacks with a missing, mismatched, or replayed state', async () => {
      const { admin } = await createUsers();

      const noState = await request(server)
        .get(`${API}/storage/google/callback`)
        .query({ code: 'valid-code' })
        .expect(302);
      expect(noState.headers.location).toContain('drive=error');
      expect(noState.headers.location).toContain('reason=state');

      const wrongState = await request(server)
        .get(`${API}/storage/google/callback`)
        .query({ code: 'valid-code', state: 'forged-state' })
        .expect(302);
      expect(wrongState.headers.location).toContain('reason=state');

      const { state } = await connectDrive(admin.token);
      // Replay of a consumed state fails while the connection stays intact.
      const replay = await request(server)
        .get(`${API}/storage/google/callback`)
        .query({ code: 'valid-code', state })
        .expect(302);
      expect(replay.headers.location).toContain('reason=state');
      const status = await get('/storage/google/status', admin.token).expect(200);
      expect(status.body.connected).toBe(true);
    });

    it('handles consent denial and failed code exchange without storing tokens', async () => {
      const { admin } = await createUsers();

      const started = await post('/storage/google/connect', admin.token).expect(201);
      const state = new URL(started.body.url).searchParams.get('state') as string;
      const denied = await request(server)
        .get(`${API}/storage/google/callback`)
        .query({ error: 'access_denied', state })
        .expect(302);
      expect(denied.headers.location).toContain('reason=denied');

      const restarted = await post('/storage/google/connect', admin.token).expect(201);
      const state2 = new URL(restarted.body.url).searchParams.get('state') as string;
      const failed = await request(server)
        .get(`${API}/storage/google/callback`)
        .query({ code: 'bad-code', state: state2 })
        .expect(302);
      expect(failed.headers.location).toContain('reason=exchange');

      const status = await get('/storage/google/status', admin.token).expect(200);
      expect(status.body.connected).toBe(false);
      const row = await prisma.googleDriveConnection.findFirst();
      expect(row?.encryptedRefreshToken).toBeNull();
    });

    it('allows only ADMIN to disconnect and keeps Drive/DB files intact', async () => {
      const { alice, admin } = await createUsers();
      const documentId = await createDocument(alice.token);
      await connectDrive(admin.token);
      await uploadFile(documentId, alice.token).expect(201);

      const denied = await post('/storage/google/disconnect', alice.token).expect(403);
      expect(denied.body.code).toBe('FORBIDDEN');

      const disconnected = await post('/storage/google/disconnect', admin.token).expect(200);
      expect(disconnected.body.connected).toBe(false);

      const status = await get('/storage/google/status', admin.token).expect(200);
      expect(status.body.connected).toBe(false);

      // Existing metadata survives the disconnect.
      const files = await get(`/documents/${documentId}/files`, alice.token).expect(200);
      expect(files.body.total).toBe(1);
      expect(files.body.items[0].uploadStatus).toBe(FileUploadStatus.UPLOADED);

      // New uploads are refused until reconnected.
      const blocked = await uploadFile(documentId, alice.token);
      expect(blocked.status).toBe(409);
      expect(blocked.body.code).toBe('DRIVE_NOT_CONNECTED');

      const again = await post('/storage/google/disconnect', admin.token).expect(409);
      expect(again.body.code).toBe('DRIVE_NOT_CONNECTED');
    });
  });

  describe('file upload, download, and deletion', () => {
    it('rejects uploads when Drive is not connected, before any row is created', async () => {
      const { alice } = await createUsers();
      const documentId = await createDocument(alice.token);
      const result = await uploadFile(documentId, alice.token);
      expect(result.status).toBe(409);
      expect(result.body.code).toBe('DRIVE_NOT_CONNECTED');
      const count = await prisma.documentFile.count();
      expect(count).toBe(0);
    });

    it('uploads an attachment for the document owner only', async () => {
      const { alice, bob, admin } = await createUsers();
      await connectDrive(admin.token);
      const documentId = await createDocument(alice.token);

      await uploadFile(documentId, bob.token).expect(404);
      await uploadFile('00000000-0000-0000-0000-000000000000', alice.token).expect(404);

      const uploaded = await uploadFile(documentId, alice.token);
      expect(uploaded.status).toBe(201);
      expect(uploaded.body.uploadStatus).toBe(FileUploadStatus.UPLOADED);
      expect(uploaded.body.originalFilename).toBe('laporan.txt');
      expect(uploaded.body.fileSize).toBe('11');
      // Drive identifiers never leave the API.
      expect(uploaded.body.externalFileId).toBeUndefined();

      const list = await get(`/documents/${documentId}/files`, alice.token).expect(200);
      expect(list.body.total).toBe(1);
      expect(list.body.items[0].externalFileId).toBeUndefined();

      const stored = await prisma.documentFile.findFirst();
      expect(stored?.externalFileId).toBeTruthy();
      expect(stored?.uploadStatus).toBe(FileUploadStatus.UPLOADED);
      expect(stored?.storageProvider).toBe('GOOGLE_DRIVE');

      const audit = await prisma.activityLog.findFirst({
        where: { action: 'FILE_UPLOADED' },
      });
      expect(audit).toBeTruthy();
      expect(JSON.stringify(audit?.metadata ?? {})).not.toContain('laporan.txt');
    });

    it('rejects missing and oversized files with stable codes', async () => {
      const { alice, admin } = await createUsers();
      await connectDrive(admin.token);
      const documentId = await createDocument(alice.token);

      const missing = await request(server)
        .post(`${API}/documents/${documentId}/files`)
        .set('Authorization', `Bearer ${alice.token}`)
        .expect(400);
      expect(missing.body.code).toBe('FILE_REQUIRED');

      const oversized = await uploadFile(
        documentId,
        alice.token,
        'x'.repeat(2048),
        'besar.txt',
      );
      expect(oversized.status).toBe(413);
      expect(oversized.body.code).toBe('FILE_TOO_LARGE');
      expect(await prisma.documentFile.count()).toBe(0);
    });

    it('streams downloads to the owner and hides them from everyone else', async () => {
      const { alice, bob, admin } = await createUsers();
      await connectDrive(admin.token);
      const documentId = await createDocument(alice.token);
      const uploaded = await uploadFile(documentId, alice.token).expect(201);
      const fileId = uploaded.body.id as string;

      const download = await get(`/files/${fileId}/download`, alice.token).expect(200);
      expect(download.headers['content-disposition']).toContain('laporan.txt');
      expect(download.headers['content-type']).toContain('text/plain');
      expect(download.headers['x-content-type-options']).toBe('nosniff');
      expect(download.text).toBe('content-of-fake-drive-file-1');

      await get(`/files/${fileId}/download`, bob.token).expect(404);
      await get(`/files/${fileId}`, bob.token).expect(404);
    });

    it('marks a Drive-side missing file as DRIVE_FILE_MISSING', async () => {
      const { alice, admin } = await createUsers();
      await connectDrive(admin.token);
      const documentId = await createDocument(alice.token);
      const uploaded = await uploadFile(documentId, alice.token).expect(201);
      const stored = await prisma.documentFile.findFirst();
      fakeDrive.removeFile(stored?.externalFileId as string);

      const download = await get(`/files/${uploaded.body.id}/download`, alice.token);
      expect(download.status).toBe(404);
      expect(download.body.code).toBe('DRIVE_FILE_MISSING');
    });

    it('soft-deletes files for the owner and trashes the Drive copy', async () => {
      const { alice, bob, admin } = await createUsers();
      await connectDrive(admin.token);
      const documentId = await createDocument(alice.token);
      const uploaded = await uploadFile(documentId, alice.token).expect(201);
      const fileId = uploaded.body.id as string;
      const stored = await prisma.documentFile.findFirst();

      const denied = await del(`/files/${fileId}`, bob.token).expect(404);
      expect(denied.body.code).toBe('NOT_FOUND');

      const removed = await del(`/files/${fileId}`, alice.token).expect(200);
      expect(removed.body.success).toBe(true);
      expect(fakeDrive.trashedIds).toContain(stored?.externalFileId);

      const after = await prisma.documentFile.findFirst();
      expect(after?.deletedAt).toBeTruthy();
      expect(after?.uploadStatus).toBe(FileUploadStatus.DELETED);

      await get(`/files/${fileId}`, alice.token).expect(404);
      await get(`/files/${fileId}/download`, alice.token).expect(404);
      const list = await get(`/documents/${documentId}/files`, alice.token).expect(200);
      expect(list.body.total).toBe(0);

      const audit = await prisma.activityLog.findFirst({
        where: { action: 'FILE_DELETED' },
      });
      expect(audit).toBeTruthy();
    });

    it('maps Google quota errors during upload to DRIVE_QUOTA_EXCEEDED', async () => {
      const { alice, admin } = await createUsers();
      await connectDrive(admin.token);
      const documentId = await createDocument(alice.token);
      fakeDrive.failUpload = new DriveApiError(
        403,
        'storageQuotaExceeded',
        'The user has exceeded their storage quota',
      );

      const result = await uploadFile(documentId, alice.token);
      expect(result.status).toBe(507);
      expect(result.body.code).toBe('DRIVE_QUOTA_EXCEEDED');

      const row = await prisma.documentFile.findFirst();
      expect(row?.uploadStatus).toBe(FileUploadStatus.FAILED);
      expect(row?.externalFileId).toBeNull();
    });
  });

  describe('quota monitoring and metadata synchronization', () => {
    it('reports Drive quota combined with MySQL file aggregates', async () => {
      const { alice, admin } = await createUsers();
      const notConnected = await get('/storage/google/quota', admin.token);
      expect(notConnected.status).toBe(409);
      expect(notConnected.body.code).toBe('DRIVE_NOT_CONNECTED');

      await connectDrive(admin.token);
      const documentId = await createDocument(alice.token);
      await uploadFile(documentId, alice.token).expect(201);

      const quota = await get('/storage/google/quota', admin.token).expect(200);
      expect(quota.body.drive.limit).toBe('15000000000');
      expect(quota.body.drive.usage).toBe('12345');
      expect(quota.body.drive.usageInDriveTrash).toBe('345');
      expect(quota.body.files.count).toBe(1);
      expect(quota.body.files.totalBytes).toBe('11');
      expect(quota.body.files.byStatus.UPLOADED).toBe(1);
      expect(quota.body.checkedAt).toBeTruthy();
    });

    it('is ADMIN-only for status, quota, monitoring, and sync', async () => {
      const { alice, admin } = await createUsers();
      await connectDrive(admin.token);

      for (const path of [
        '/storage/google/status',
        '/storage/google/quota',
        '/storage/google/monitoring',
      ]) {
        const denied = await get(path, alice.token).expect(403);
        expect(denied.body.code).toBe('FORBIDDEN');
      }
      const syncDenied = await post('/storage/google/sync', alice.token).expect(403);
      expect(syncDenied.body.code).toBe('FORBIDDEN');

      await get('/storage/google/status', admin.token).expect(200);
      await get('/storage/google/quota', admin.token).expect(200);
      await get('/storage/google/monitoring', admin.token).expect(200);
      const allowed = await post('/storage/google/sync', admin.token).expect(200);
      expect(allowed.body.compared).toBe(0);
    });

    it('never exposes Drive credentials in admin responses', async () => {
      const { admin } = await createUsers();
      await connectDrive(admin.token);

      for (const path of [
        '/storage/google/status',
        '/storage/google/quota',
        '/storage/google/monitoring',
      ]) {
        const response = await get(path, admin.token).expect(200);
        expect(JSON.stringify(response.body)).not.toMatch(
          /accessToken|refreshToken|clientSecret|encrypted|oauthState/i,
        );
      }
    });

    it('reconciles drifted sizes, flags missing files, and counts orphans', async () => {
      const { alice, admin } = await createUsers();
      await connectDrive(admin.token);
      const documentId = await createDocument(alice.token);
      await uploadFile(documentId, alice.token).expect(201);
      const stored = await prisma.documentFile.findFirst();
      const externalId = stored?.externalFileId as string;

      fakeDrive.seedFile({ id: 'orphan-drive-file', name: 'orphan.txt' });

      // Drift: someone changed the file in Drive (size) — sync adopts Drive values.
      fakeDrive.removeFile(externalId);
      fakeDrive.seedFile({ id: externalId, name: 'renamed-in-drive.txt', size: 999 });
      await prisma.documentFile.update({
        where: { id: stored?.id as string },
        data: { fileSize: BigInt(1) },
      });

      const first = await post('/storage/google/sync', admin.token).expect(200);
      expect(first.body.compared).toBe(1);
      expect(first.body.updated).toBe(1);
      expect(first.body.missingInDrive).toBe(0);
      expect(first.body.orphanedInDrive).toBe(1);

      const reconciled = await prisma.documentFile.findFirst();
      expect(reconciled?.fileSize).toBe(BigInt(999));
      expect(reconciled?.originalFilename).toBe('renamed-in-drive.txt');
      expect(reconciled?.uploadStatus).toBe(FileUploadStatus.UPLOADED);

      // Missing: the file disappears from Drive entirely.
      fakeDrive.removeFile(externalId);
      const second = await post('/storage/google/sync', admin.token).expect(200);
      expect(second.body.missingInDrive).toBe(1);
      expect(second.body.orphanedInDrive).toBe(1);
      const flagged = await prisma.documentFile.findFirst();
      expect(flagged?.uploadStatus).toBe(FileUploadStatus.FAILED);

      const audit = await prisma.activityLog.findMany({
        where: { action: 'DRIVE_SYNC_COMPLETED' },
        orderBy: { createdAt: 'asc' },
      });
      expect(audit).toHaveLength(2);
      expect(audit[0].metadata).toMatchObject({ compared: 1, updated: 1 });
    });

    it('marks rows stuck in PENDING as FAILED during sync', async () => {
      const { alice, admin } = await createUsers();
      await connectDrive(admin.token);
      const documentId = await createDocument(alice.token);

      const staleAt = new Date(Date.now() - 10 * 60 * 1000);
      await prisma.documentFile.create({
        data: {
          documentId,
          ownerId: alice.id,
          originalFilename: 'stuck.txt',
          mimeType: 'text/plain',
          fileSize: BigInt(5),
          uploadStatus: FileUploadStatus.PENDING,
          createdAt: staleAt,
          updatedAt: staleAt,
        },
      });

      const result = await post('/storage/google/sync', admin.token).expect(200);
      expect(result.body.stalePending).toBe(1);
      const row = await prisma.documentFile.findFirst();
      expect(row?.uploadStatus).toBe(FileUploadStatus.FAILED);
    });
  });
});
