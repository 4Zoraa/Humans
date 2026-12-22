import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  AccountStatus,
  DispositionStatus,
  DispositionType,
  DocumentStatus,
  DocumentType,
  FileUploadStatus,
  JobStatus,
  NotificationType,
  OrganizationProfileType,
  StorageProvider,
  UserRole,
} from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { LoginThrottleService } from '../src/auth/services';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma';
import { resetDatabase } from './db-reset';

const API = '/api/v1';
const password = 'Password1234';

describe('Authorization and resource ownership (Phase 4 e2e)', () => {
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
    await resetDatabase(prisma);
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

  function patch(path: string, token: string, body: object) {
    return request(server)
      .patch(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  function put(path: string, token: string, body: object) {
    return request(server)
      .put(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  function del(path: string, token: string) {
    return request(server)
      .delete(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function createFixtures() {
    const alice = await createUser('alice');
    const bob = await createUser('bob');
    const carol = await createUser('carol');
    const admin = await createUser('admin', UserRole.ADMIN);

    const document = await prisma.document.create({
      data: {
        ownerId: alice.id,
        documentType: DocumentType.INCOMING_LETTER,
        documentNumber: '001/SECRET/2026',
        title: 'Alice private document',
        subject: 'Private subject',
        content: 'TOP SECRET CONTENT',
        status: DocumentStatus.ACTIVE,
      },
    });
    const otherDocument = await prisma.document.create({
      data: {
        ownerId: alice.id,
        documentType: DocumentType.OUTGOING_LETTER,
        title: 'Alice other document',
        content: 'OTHER SECRET CONTENT',
        status: DocumentStatus.ACTIVE,
      },
    });
    const file = await prisma.documentFile.create({
      data: {
        documentId: document.id,
        ownerId: alice.id,
        originalFilename: 'secret.pdf',
        mimeType: 'application/pdf',
        fileSize: BigInt(2048),
        storageProvider: StorageProvider.GOOGLE_DRIVE,
        externalFileId: 'drive-secret-id',
        uploadStatus: FileUploadStatus.UPLOADED,
      },
    });
    const revision = await prisma.documentRevision.create({
      data: {
        documentId: document.id,
        editorId: alice.id,
        revisionNumber: 1,
        contentSnapshot: 'SECRET REVISION CONTENT',
        changeSummary: 'Private revision',
      },
    });
    const template = await prisma.documentTemplate.create({
      data: {
        ownerId: alice.id,
        name: 'Alice private template',
        content: 'PRIVATE TEMPLATE CONTENT',
        isSystemTemplate: false,
      },
    });
    const systemTemplate = await prisma.documentTemplate.create({
      data: {
        ownerId: null,
        name: 'System template',
        content: 'SYSTEM TEMPLATE CONTENT',
        isSystemTemplate: true,
      },
    });
    const aliceProfile = await prisma.organizationProfile.create({
      data: {
        ownerId: alice.id,
        profileType: OrganizationProfileType.PERSONAL,
        organizationName: 'Alice Personal Org',
        email: 'alice@example.com',
      },
    });
    const bobProfile = await prisma.organizationProfile.create({
      data: {
        ownerId: bob.id,
        profileType: OrganizationProfileType.PERSONAL,
        organizationName: 'Bob Personal Org',
      },
    });
    const mainProfile = await prisma.organizationProfile.create({
      data: {
        ownerId: null,
        profileType: OrganizationProfileType.MAIN,
        mainProfileKey: 'MAIN',
        organizationName: 'Main Organization',
      },
    });
    const notification = await prisma.notification.create({
      data: {
        recipientId: alice.id,
        title: 'Alice notification',
        message: 'PRIVATE NOTIFICATION',
        notificationType: NotificationType.DOCUMENT_SHARED,
        relatedDocumentId: document.id,
      },
    });
    const importJob = await prisma.importJob.create({
      data: {
        ownerId: alice.id,
        status: JobStatus.PENDING,
        filename: 'alice-import.xlsx',
      },
    });
    const exportJob = await prisma.exportJob.create({
      data: {
        ownerId: alice.id,
        status: JobStatus.PENDING,
        filename: 'alice-export.xlsx',
      },
    });

    return {
      alice,
      bob,
      carol,
      admin,
      document,
      otherDocument,
      file,
      revision,
      template,
      systemTemplate,
      aliceProfile,
      bobProfile,
      mainProfile,
      notification,
      importJob,
      exportJob,
    };
  }

  it('rejects unauthenticated access to protected Phase 4 routes', async () => {
    const routes = [
      '/users/me',
      '/users/me/login-history',
      '/users/me/activity',
      '/documents',
      '/files/00000000-0000-0000-0000-000000000000',
      '/revisions/00000000-0000-0000-0000-000000000000',
      '/templates',
      '/organization-profiles',
      '/organization-profiles/main',
      '/notifications',
      '/import-jobs',
      '/export-jobs',
      '/admin/users',
      '/admin/activity',
      '/admin/storage/summary',
      '/admin/settings',
    ];

    for (const route of routes) {
      const res = await get(route).expect(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
    }
  });

  it('allows a user to access their own account and owned resources', async () => {
    const f = await createFixtures();

    const me = await get('/users/me', f.alice.token).expect(200);
    expect(me.body.id).toBe(f.alice.id);
    expect(me.body.passwordHash).toBeUndefined();

    const list = await get('/documents', f.alice.token).expect(200);
    expect(list.body.items.map((item: { id: string }) => item.id)).toContain(f.document.id);
    expect(list.body.items[0].content).toBeUndefined();

    const detail = await get(`/documents/${f.document.id}`, f.alice.token).expect(200);
    expect(detail.body.content).toBe('TOP SECRET CONTENT');

    const files = await get(`/documents/${f.document.id}/files`, f.alice.token).expect(200);
    expect(files.body.items[0].fileSize).toBe('2048');
    expect(files.body.items[0].externalFileId).toBeUndefined();

    const file = await get(`/files/${f.file.id}`, f.alice.token).expect(200);
    expect(file.body.originalFilename).toBe('secret.pdf');

    const revisions = await get(`/documents/${f.document.id}/revisions`, f.alice.token).expect(200);
    expect(revisions.body.items[0].contentSnapshot).toBeUndefined();

    const revision = await get(`/revisions/${f.revision.id}`, f.alice.token).expect(200);
    expect(revision.body.contentSnapshot).toBe('SECRET REVISION CONTENT');

    const templates = await get('/templates', f.alice.token).expect(200);
    const templateIds = templates.body.items.map((item: { id: string }) => item.id);
    expect(templateIds).toContain(f.template.id);
    expect(templateIds).toContain(f.systemTemplate.id);
    await get(`/templates/${f.template.id}`, f.alice.token).expect(200);
    await get(`/templates/${f.systemTemplate.id}`, f.alice.token).expect(200);

    const profiles = await get('/organization-profiles', f.alice.token).expect(200);
    expect(profiles.body.items.map((item: { id: string }) => item.id)).toContain(f.aliceProfile.id);
    await get(`/organization-profiles/${f.aliceProfile.id}`, f.alice.token).expect(200);
    await get('/organization-profiles/main', f.alice.token).expect(200);

    const updatedProfile = await patch(
      `/organization-profiles/${f.aliceProfile.id}`,
      f.alice.token,
      { organizationName: 'Alice Updated Org' },
    ).expect(200);
    expect(updatedProfile.body.organizationName).toBe('Alice Updated Org');

    const notifications = await get('/notifications', f.alice.token).expect(200);
    expect(notifications.body.items.map((item: { id: string }) => item.id)).toContain(
      f.notification.id,
    );
    await get(`/notifications/${f.notification.id}`, f.alice.token).expect(200);

    const importJobs = await get('/import-jobs', f.alice.token).expect(200);
    expect(importJobs.body.items[0].id).toBe(f.importJob.id);
    await get(`/import-jobs/${f.importJob.id}`, f.alice.token).expect(200);

    const exportJobs = await get('/export-jobs', f.alice.token).expect(200);
    expect(exportJobs.body.items[0].id).toBe(f.exportJob.id);
    await get(`/export-jobs/${f.exportJob.id}`, f.alice.token).expect(200);

    const loginHistory = await get('/users/me/login-history', f.alice.token).expect(200);
    expect(loginHistory.body.total).toBeGreaterThan(0);

    const activity = await get('/users/me/activity', f.alice.token).expect(200);
    expect(activity.body.items[0].action).toBe('PERSONAL_ORGANIZATION_PROFILE_UPDATED');
  });

  it('returns 404 for another user private resources', async () => {
    const f = await createFixtures();

    const paths = [
      `/documents/${f.document.id}`,
      `/documents/${f.document.id}/files`,
      `/documents/${f.document.id}/revisions`,
      `/files/${f.file.id}`,
      `/revisions/${f.revision.id}`,
      `/templates/${f.template.id}`,
      `/organization-profiles/${f.aliceProfile.id}`,
      `/notifications/${f.notification.id}`,
      `/import-jobs/${f.importJob.id}`,
      `/export-jobs/${f.exportJob.id}`,
    ];
    for (const path of paths) {
      const res = await get(path, f.bob.token).expect(404);
      expect(res.body.code).toBe('NOT_FOUND');
    }

    const documents = await get('/documents', f.bob.token).expect(200);
    expect(documents.body.items.map((item: { id: string }) => item.id)).not.toContain(
      f.document.id,
    );

    const notifications = await get('/notifications', f.bob.token).expect(200);
    expect(notifications.body.items).toEqual([]);

    const importJobs = await get('/import-jobs', f.bob.token).expect(200);
    expect(importJobs.body.items).toEqual([]);

    const templates = await get('/templates', f.bob.token).expect(200);
    const templateIds = templates.body.items.map((item: { id: string }) => item.id);
    expect(templateIds).toContain(f.systemTemplate.id);
    expect(templateIds).not.toContain(f.template.id);

    const profileUpdate = await patch(
      `/organization-profiles/${f.aliceProfile.id}`,
      f.bob.token,
      { organizationName: 'Stolen Org' },
    ).expect(404);
    expect(profileUpdate.body.code).toBe('NOT_FOUND');

    await patch(`/organization-profiles/${f.mainProfile.id}`, f.bob.token, {
      organizationName: 'Unauthorized Main Change',
    }).expect(403);

    await get('/organization-profiles/main', f.bob.token).expect(200);
  });

  it('lets admins manage account metadata but not private document content', async () => {
    const f = await createFixtures();

    const users = await get('/admin/users', f.admin.token).expect(200);
    expect(users.body.items.map((item: { id: string }) => item.id)).toContain(f.alice.id);
    expect(JSON.stringify(users.body)).not.toContain('passwordHash');

    const target = await get(`/admin/users/${f.alice.id}`, f.admin.token).expect(200);
    expect(target.body.username).toBe('alice');
    expect(target.body.passwordHash).toBeUndefined();

    const privatePaths = [
      `/documents/${f.document.id}`,
      `/documents/${f.document.id}/files`,
      `/documents/${f.document.id}/revisions`,
      `/files/${f.file.id}`,
      `/revisions/${f.revision.id}`,
      `/templates/${f.template.id}`,
      `/organization-profiles/${f.aliceProfile.id}`,
      `/notifications/${f.notification.id}`,
      `/import-jobs/${f.importJob.id}`,
      `/export-jobs/${f.exportJob.id}`,
    ];
    for (const path of privatePaths) {
      await get(path, f.admin.token).expect(404);
    }

    const adminDocuments = await get('/documents', f.admin.token).expect(200);
    expect(adminDocuments.body.items).toEqual([]);

    const storage = await get('/admin/storage/summary', f.admin.token).expect(200);
    expect(storage.body.files.active).toBe(1);
    expect(storage.body.files.totalBytes).toBe('2048');
    expect(JSON.stringify(storage.body)).not.toContain('secret.pdf');
    expect(JSON.stringify(storage.body)).not.toContain('drive-secret-id');

    await get('/admin/activity', f.admin.token).expect(200);
  });

  it('denies non-admin users access to admin management routes', async () => {
    const f = await createFixtures();

    for (const path of [
      '/admin/users',
      '/admin/activity',
      '/admin/storage/summary',
      '/admin/settings',
    ]) {
      const res = await get(path, f.alice.token).expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }

    await patch(`/admin/users/${f.bob.id}/status`, f.alice.token, {
      status: AccountStatus.DISABLED,
    }).expect(403);
    await del(`/admin/users/${f.bob.id}`, f.alice.token).expect(403);
    await put('/admin/settings/custom.setting', f.alice.token, { value: true }).expect(403);
  });

  it('grants document access only through an active disposition for the specific document', async () => {
    const f = await createFixtures();
    const now = Date.now();

    await prisma.disposition.create({
      data: {
        documentId: f.document.id,
        senderId: f.alice.id,
        recipientId: f.bob.id,
        instruction: 'Please review this document',
        dispositionType: DispositionType.FORWARD,
        status: DispositionStatus.PENDING,
        expiresAt: new Date(now + 60_000),
      },
    });

    const shared = await get(`/documents/${f.document.id}`, f.bob.token).expect(200);
    expect(shared.body.content).toBe('TOP SECRET CONTENT');

    const sharedList = await get('/documents', f.bob.token).expect(200);
    expect(sharedList.body.items.map((item: { id: string }) => item.id)).toContain(
      f.document.id,
    );
    expect(sharedList.body.items.map((item: { id: string }) => item.id)).not.toContain(
      f.otherDocument.id,
    );

    await get(`/documents/${f.otherDocument.id}`, f.bob.token).expect(404);
    await get(`/documents/${f.document.id}/revisions`, f.bob.token).expect(404);
    await get(`/revisions/${f.revision.id}`, f.bob.token).expect(404);

    await prisma.disposition.create({
      data: {
        documentId: f.document.id,
        senderId: f.alice.id,
        recipientId: f.carol.id,
        instruction: 'Note only, not a forwarding grant',
        dispositionType: DispositionType.NOTE,
        status: DispositionStatus.PENDING,
      },
    });
    await prisma.disposition.create({
      data: {
        documentId: f.document.id,
        senderId: f.alice.id,
        recipientId: f.carol.id,
        instruction: 'Expired forward',
        dispositionType: DispositionType.FORWARD,
        status: DispositionStatus.PENDING,
        expiresAt: new Date(now - 60_000),
      },
    });
    await prisma.disposition.create({
      data: {
        documentId: f.document.id,
        senderId: f.alice.id,
        recipientId: f.carol.id,
        instruction: 'Revoked forward',
        dispositionType: DispositionType.FORWARD,
        status: DispositionStatus.PENDING,
        revokedAt: new Date(now - 1_000),
      },
    });

    await get(`/documents/${f.document.id}`, f.carol.token).expect(404);
  });

  it('disables and reactivates accounts, immediately revoking existing sessions', async () => {
    const f = await createFixtures();

    const disabled = await patch(
      `/admin/users/${f.bob.id}/status`,
      f.admin.token,
      { status: AccountStatus.DISABLED },
    ).expect(200);
    expect(disabled.body.accountStatus).toBe(AccountStatus.DISABLED);

    const revoked = await get('/users/me', f.bob.token).expect(401);
    expect(revoked.body.code).toBe('UNAUTHENTICATED');
    const blockedLogin = await login('bob').expect(401);
    expect(blockedLogin.body.code).toBe('INVALID_CREDENTIALS');

    const reactivated = await patch(
      `/admin/users/${f.bob.id}/status`,
      f.admin.token,
      { status: AccountStatus.ACTIVE },
    ).expect(200);
    expect(reactivated.body.accountStatus).toBe(AccountStatus.ACTIVE);
    await login('bob').expect(200);

    const selfDisable = await patch(
      `/admin/users/${f.admin.id}/status`,
      f.admin.token,
      { status: AccountStatus.DISABLED },
    ).expect(409);
    expect(selfDisable.body.code).toBe('CANNOT_MODIFY_SELF');

    const activity = await get(
      '/admin/activity?action=ACCOUNT_DISABLED',
      f.admin.token,
    ).expect(200);
    expect(activity.body.total).toBe(1);
  });

  it('prevents administrators from disabling or deleting peer administrators', async () => {
    const admin = await createUser('admin', UserRole.ADMIN);
    const peer = await createUser('peer-admin', UserRole.ADMIN);
    const regular = await createUser('regular');

    const peerSessions = await prisma.session.count({
      where: { userId: peer.id, revokedAt: null },
    });
    expect(peerSessions).toBeGreaterThan(0);

    const disablePeer = await patch(`/admin/users/${peer.id}/status`, admin.token, {
      status: AccountStatus.DISABLED,
    }).expect(403);
    expect(disablePeer.body.code).toBe('FORBIDDEN');
    expect((await prisma.user.findUnique({ where: { id: peer.id } }))!.accountStatus).toBe(
      AccountStatus.ACTIVE,
    );
    expect(
      await prisma.session.count({ where: { userId: peer.id, revokedAt: null } }),
    ).toBe(peerSessions);
    await get('/users/me', peer.token).expect(200);

    const deletePeer = await del(`/admin/users/${peer.id}`, admin.token).expect(403);
    expect(deletePeer.body.code).toBe('FORBIDDEN');
    const peerAfter = await prisma.user.findUnique({ where: { id: peer.id } });
    expect(peerAfter!.accountStatus).toBe(AccountStatus.ACTIVE);
    expect(peerAfter!.deletedAt).toBeNull();
    await get('/users/me', peer.token).expect(200);

    await patch(`/admin/users/${regular.id}/status`, admin.token, {
      status: AccountStatus.DISABLED,
    }).expect(200);
    await del(`/admin/users/${regular.id}`, admin.token).expect(200);
    expect((await prisma.user.findUnique({ where: { id: regular.id } }))!.accountStatus).toBe(
      AccountStatus.DELETED,
    );
  });

  it('soft-deletes accounts and retains document content for the retention window', async () => {
    const f = await createFixtures();
    const bobDocument = await prisma.document.create({
      data: {
        ownerId: f.bob.id,
        documentType: DocumentType.INTERNAL_LETTER,
        title: 'Bob retained document',
        content: 'RETAINED CONTENT',
        status: DocumentStatus.ACTIVE,
      },
    });
    const bobFile = await prisma.documentFile.create({
      data: {
        documentId: bobDocument.id,
        ownerId: f.bob.id,
        originalFilename: 'bob-retained.pdf',
        mimeType: 'application/pdf',
        fileSize: BigInt(4096),
        externalFileId: 'drive-bob-retained',
        uploadStatus: FileUploadStatus.UPLOADED,
      },
    });
    const bobRevision = await prisma.documentRevision.create({
      data: {
        documentId: bobDocument.id,
        editorId: f.bob.id,
        revisionNumber: 1,
        contentSnapshot: 'RETAINED REVISION',
      },
    });
    const disposition = await prisma.disposition.create({
      data: {
        documentId: f.document.id,
        senderId: f.alice.id,
        recipientId: f.bob.id,
        instruction: 'Bob can read before deletion',
        dispositionType: DispositionType.FORWARD,
        status: DispositionStatus.PENDING,
      },
    });

    const deleted = await del(`/admin/users/${f.bob.id}`, f.admin.token).expect(200);
    expect(deleted.body.success).toBe(true);
    expect(deleted.body.retentionDays).toBe(30);
    expect(deleted.body.documentsRetained).toBe(1);
    expect(deleted.body.filesRetained).toBe(1);

    const deletedUser = await prisma.user.findUnique({ where: { id: f.bob.id } });
    expect(deletedUser?.accountStatus).toBe(AccountStatus.DELETED);
    expect(deletedUser?.deletedAt).toBeTruthy();

    const retainedDocument = await prisma.document.findUnique({
      where: { id: bobDocument.id },
    });
    expect(retainedDocument?.status).toBe(DocumentStatus.DELETED);
    expect(retainedDocument?.deletedAt).toBeTruthy();
    expect(retainedDocument?.content).toBe('RETAINED CONTENT');

    const retainedFile = await prisma.documentFile.findUnique({
      where: { id: bobFile.id },
    });
    expect(retainedFile?.deletedAt).toBeTruthy();
    expect(retainedFile?.externalFileId).toBe('drive-bob-retained');

    const retainedRevision = await prisma.documentRevision.findUnique({
      where: { id: bobRevision.id },
    });
    expect(retainedRevision?.contentSnapshot).toBe('RETAINED REVISION');

    const revokedDisposition = await prisma.disposition.findUnique({
      where: { id: disposition.id },
    });
    expect(revokedDisposition?.revokedAt).toBeTruthy();

    await get('/users/me', f.bob.token).expect(401);
    await login('bob').expect(401);

    const metadata = await get(`/admin/users/${f.bob.id}`, f.admin.token).expect(200);
    expect(metadata.body.accountStatus).toBe(AccountStatus.DELETED);

    await get(`/documents/${bobDocument.id}`, f.admin.token).expect(404);

    const selfDelete = await del(`/admin/users/${f.admin.id}`, f.admin.token).expect(409);
    expect(selfDelete.body.code).toBe('CANNOT_MODIFY_SELF');

    const repeatDelete = await del(`/admin/users/${f.bob.id}`, f.admin.token).expect(409);
    expect(repeatDelete.body.code).toBe('ACCOUNT_ALREADY_DELETED');
  });

  it('lets admins manage main organization settings and protected application settings', async () => {
    const f = await createFixtures();

    const mainUpdate = await patch(
      `/organization-profiles/${f.mainProfile.id}`,
      f.admin.token,
      { organizationName: 'Updated Main Organization' },
    ).expect(200);
    expect(mainUpdate.body.organizationName).toBe('Updated Main Organization');

    await patch(`/organization-profiles/${f.mainProfile.id}`, f.alice.token, {
      organizationName: 'User Cannot Change Main',
    }).expect(403);

    await patch(`/organization-profiles/${f.aliceProfile.id}`, f.admin.token, {
      organizationName: 'Admin Cannot Change Personal',
    }).expect(404);

    const settings = await get('/admin/settings', f.admin.token).expect(200);
    expect(Array.isArray(settings.body)).toBe(true);

    const setting = await put('/admin/settings/letters.footer', f.admin.token, {
      value: { enabled: true, label: 'Humans' },
    }).expect(200);
    expect(setting.body.key).toBe('letters.footer');

    const updatedSettings = await get('/admin/settings', f.admin.token).expect(200);
    expect(
      updatedSettings.body.some((item: { key: string }) => item.key === 'letters.footer'),
    ).toBe(true);

    const reservedUpdate = await put(
      '/admin/settings/initial_admin_completed',
      f.admin.token,
      { value: { bypass: true } },
    ).expect(409);
    expect(reservedUpdate.body.code).toBe('RESERVED_SETTING');

    const reservedDelete = await del(
      '/admin/settings/initial_admin_completed',
      f.admin.token,
    ).expect(409);
    expect(reservedDelete.body.code).toBe('RESERVED_SETTING');

    const activity = await get(
      '/admin/activity?action=SETTING_UPDATED',
      f.admin.token,
    ).expect(200);
    expect(activity.body.total).toBe(1);
    expect(JSON.stringify(activity.body.items)).not.toContain('Humans');
  });
});
