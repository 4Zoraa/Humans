import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  DispositionStatus,
  DispositionType,
  DocumentStatus,
  DocumentType,
  FileUploadStatus,
  StorageProvider,
  UserRole,
} from '@prisma/client';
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

describe('Document mutations (Phase 7 e2e)', () => {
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

  const validDocument = {
    documentType: DocumentType.INCOMING_LETTER,
    documentNumber: '001/SECRET/2026',
    title: 'Quarterly report',
    subject: 'Q4 summary',
    content: 'CONFIDENTIAL BODY',
    senderName: 'Sender Ltd',
    recipientName: 'Recipient Inc',
    documentDate: '2026-01-15',
    receivedDate: '2026-01-16',
  };

  it('rejects unauthenticated access to document mutation routes', async () => {
    const id = '00000000-0000-0000-0000-000000000000';
    await post('/documents').expect(401);
    await request(server)
      .patch(`${API}/documents/${id}`)
      .send({})
      .expect(401);
    await request(server).delete(`${API}/documents/${id}`).expect(401);
    await post(`/documents/${id}/restore`).expect(401);
    await get('/documents/deleted').expect(401);
  });

  it('creates a document owned by the caller and lists it for the owner only', async () => {
    const { alice, bob } = await createUsers();

    const created = await post('/documents', alice.token, validDocument).expect(201);
    expect(created.body.id).toBeTruthy();
    expect(created.body.ownerId).toBe(alice.id);
    expect(created.body.status).toBe(DocumentStatus.DRAFT);
    expect(created.body.documentNumber).toBe('001/SECRET/2026');
    expect(created.body.documentDate).toBeTruthy();

    const ownerList = await get('/documents', alice.token).expect(200);
    expect(ownerList.body.items.map((i: { id: string }) => i.id)).toContain(created.body.id);

    const otherList = await get('/documents', bob.token).expect(200);
    expect(otherList.body.items.map((i: { id: string }) => i.id)).not.toContain(created.body.id);

    await get(`/documents/${created.body.id}`, bob.token).expect(404);

    const active = await post(
      '/documents',
      alice.token,
      { ...validDocument, status: DocumentStatus.ACTIVE },
    ).expect(201);
    expect(active.body.status).toBe(DocumentStatus.ACTIVE);
  });

  it('rejects invalid document creation payloads', async () => {
    const { alice } = await createUsers();

    const missingTitle = await post('/documents', alice.token, {
      documentType: DocumentType.OTHER,
    }).expect(400);
    expect(missingTitle.body.code).toBe('VALIDATION_ERROR');

    const badType = await post('/documents', alice.token, {
      ...validDocument,
      documentType: 'NOT_A_TYPE',
    }).expect(400);
    expect(badType.body.code).toBe('VALIDATION_ERROR');

    const badDate = await post('/documents', alice.token, {
      ...validDocument,
      documentDate: 'not-a-date',
    }).expect(400);
    expect(badDate.body.code).toBe('VALIDATION_ERROR');

    const unknownField = await post('/documents', alice.token, {
      ...validDocument,
      ownerId: 'someone-else',
    }).expect(400);
    expect(unknownField.body.code).toBe('VALIDATION_ERROR');

    const deletedStatus = await post('/documents', alice.token, {
      ...validDocument,
      status: DocumentStatus.DELETED,
    }).expect(400);
    expect(deletedStatus.body.code).toBe('VALIDATION_ERROR');

    const archivedStatus = await post('/documents', alice.token, {
      ...validDocument,
      status: DocumentStatus.ARCHIVED,
    }).expect(400);
    expect(archivedStatus.body.code).toBe('VALIDATION_ERROR');
  });

  it('partially updates a document and snapshots content revisions', async () => {
    const { alice } = await createUsers();
    const created = await post('/documents', alice.token, validDocument).expect(201);

    const metadataOnly = await patch(`/documents/${created.body.id}`, alice.token, {
      subject: 'Updated subject',
    }).expect(200);
    expect(metadataOnly.body.subject).toBe('Updated subject');
    expect(metadataOnly.body.title).toBe(validDocument.title);

    let revisions = await get(`/documents/${created.body.id}/revisions`, alice.token).expect(200);
    expect(revisions.body.total).toBe(0);

    const withContent = await patch(`/documents/${created.body.id}`, alice.token, {
      content: 'REVISED BODY',
      changeSummary: 'First revision',
    }).expect(200);
    expect(withContent.body.content).toBe('REVISED BODY');

    revisions = await get(`/documents/${created.body.id}/revisions`, alice.token).expect(200);
    expect(revisions.body.total).toBe(1);
    expect(revisions.body.items[0].revisionNumber).toBe(1);
    expect(revisions.body.items[0].editorId).toBe(alice.id);
    expect(revisions.body.items[0].changeSummary).toBe('First revision');
    expect(revisions.body.items[0].contentSnapshot).toBeUndefined();

    const revisionDetail = await get(
      `/revisions/${revisions.body.items[0].id}`,
      alice.token,
    ).expect(200);
    expect(revisionDetail.body.contentSnapshot).toBe('REVISED BODY');

    await patch(`/documents/${created.body.id}`, alice.token, {
      content: 'THIRD BODY',
    }).expect(200);
    revisions = await get(`/documents/${created.body.id}/revisions`, alice.token).expect(200);
    expect(revisions.body.total).toBe(2);
    expect(revisions.body.items[0].revisionNumber).toBe(2);

    const unchanged = await patch(`/documents/${created.body.id}`, alice.token, {
      content: 'THIRD BODY',
      changeSummary: 'No actual change',
    }).expect(200);
    expect(unchanged.body.content).toBe('THIRD BODY');
    revisions = await get(`/documents/${created.body.id}/revisions`, alice.token).expect(200);
    expect(revisions.body.total).toBe(2);
  });

  it('rejects invalid updates and disallowed status transitions', async () => {
    const { alice } = await createUsers();
    const created = await post('/documents', alice.token, validDocument).expect(201);

    const badStatus = await patch(`/documents/${created.body.id}`, alice.token, {
      status: DocumentStatus.DELETED,
    }).expect(400);
    expect(badStatus.body.code).toBe('VALIDATION_ERROR');

    const badEnum = await patch(`/documents/${created.body.id}`, alice.token, {
      documentType: 'NOPE',
    }).expect(400);
    expect(badEnum.body.code).toBe('VALIDATION_ERROR');

    const unknownField = await patch(`/documents/${created.body.id}`, alice.token, {
      ownerId: 'hacked',
    }).expect(400);
    expect(unknownField.body.code).toBe('VALIDATION_ERROR');

    const archived = await patch(`/documents/${created.body.id}`, alice.token, {
      status: DocumentStatus.ARCHIVED,
    }).expect(200);
    expect(archived.body.status).toBe(DocumentStatus.ARCHIVED);
  });

  it('blocks updates from other users and administrators', async () => {
    const { alice, bob, admin } = await createUsers();
    const created = await post('/documents', alice.token, validDocument).expect(201);

    const byBob = await patch(`/documents/${created.body.id}`, bob.token, {
      title: 'Stolen title',
    }).expect(404);
    expect(byBob.body.code).toBe('NOT_FOUND');

    const byAdmin = await patch(`/documents/${created.body.id}`, admin.token, {
      title: 'Admin override',
    }).expect(404);
    expect(byAdmin.body.code).toBe('NOT_FOUND');

    const detail = await get(`/documents/${created.body.id}`, alice.token).expect(200);
    expect(detail.body.title).toBe(validDocument.title);
  });

  it('soft-deletes a document with its files and dispositions, keeping revisions', async () => {
    const { alice, bob, admin } = await createUsers();
    const created = await post('/documents', alice.token, validDocument).expect(201);
    await patch(`/documents/${created.body.id}`, alice.token, {
      content: 'VERSION ONE',
    }).expect(200);

    const file = await prisma.documentFile.create({
      data: {
        documentId: created.body.id,
        ownerId: alice.id,
        originalFilename: 'report.pdf',
        mimeType: 'application/pdf',
        fileSize: BigInt(2048),
        storageProvider: StorageProvider.GOOGLE_DRIVE,
        externalFileId: 'drive-1',
        uploadStatus: FileUploadStatus.UPLOADED,
      },
    });
    const otherFile = await prisma.documentFile.create({
      data: {
        documentId: created.body.id,
        ownerId: alice.id,
        originalFilename: 'already-removed.pdf',
        mimeType: 'application/pdf',
        fileSize: BigInt(1024),
        storageProvider: StorageProvider.GOOGLE_DRIVE,
        uploadStatus: FileUploadStatus.UPLOADED,
        deletedAt: new Date(Date.now() - 86_400_000),
      },
    });
    await prisma.disposition.create({
      data: {
        documentId: created.body.id,
        senderId: alice.id,
        recipientId: bob.id,
        instruction: 'Review this',
        dispositionType: DispositionType.FORWARD,
        status: DispositionStatus.PENDING,
      },
    });

    const deleted = await del(`/documents/${created.body.id}`, alice.token).expect(200);
    expect(deleted.body.success).toBe(true);
    expect(deleted.body.status).toBe(DocumentStatus.DELETED);
    expect(deleted.body.retentionDays).toBe(30);
    expect(deleted.body.deletedAt).toBeTruthy();

    await get(`/documents/${created.body.id}`, alice.token).expect(404);
    const ownerList = await get('/documents', alice.token).expect(200);
    expect(ownerList.body.items.map((i: { id: string }) => i.id)).not.toContain(created.body.id);

    const files = await get(`/documents/${created.body.id}/files`, alice.token).expect(404);
    expect(files.body.code).toBe('NOT_FOUND');

    const storedFile = await prisma.documentFile.findUnique({ where: { id: file.id } });
    expect(storedFile?.deletedAt).toBeTruthy();
    const retainedFile = await prisma.documentFile.findUnique({ where: { id: otherFile.id } });
    expect(retainedFile?.deletedAt).toBeTruthy();

    const storedRevision = await prisma.documentRevision.findFirst({
      where: { documentId: created.body.id },
    });
    expect(storedRevision?.contentSnapshot).toBe('VERSION ONE');

    const disposition = await prisma.disposition.findFirst({
      where: { documentId: created.body.id },
    });
    expect(disposition?.revokedAt).toBeTruthy();

    const recycleBin = await get('/documents/deleted', alice.token).expect(200);
    expect(recycleBin.body.items.map((i: { id: string }) => i.id)).toContain(created.body.id);
    expect(recycleBin.body.items[0].deletedAt).toBeTruthy();

    await get('/documents/deleted', bob.token).expect(200);
    const bobBin = await get('/documents/deleted', bob.token).expect(200);
    expect(bobBin.body.items).toEqual([]);

    const repeat = await del(`/documents/${created.body.id}`, alice.token).expect(404);
    expect(repeat.body.code).toBe('NOT_FOUND');

    const byBob = await del(`/documents/${created.body.id}`, bob.token).expect(404);
    expect(byBob.body.code).toBe('NOT_FOUND');

    const byAdmin = await del(`/documents/${created.body.id}`, admin.token).expect(404);
    expect(byAdmin.body.code).toBe('NOT_FOUND');

    const stillThere = await prisma.document.findUnique({ where: { id: created.body.id } });
    expect(stillThere?.status).toBe(DocumentStatus.DELETED);
    expect(stillThere?.content).toBe('VERSION ONE');
  });

  it('restores a soft-deleted document for its owner only', async () => {
    const { alice, bob, admin } = await createUsers();
    const created = await post('/documents', alice.token, validDocument).expect(201);
    const file = await prisma.documentFile.create({
      data: {
        documentId: created.body.id,
        ownerId: alice.id,
        originalFilename: 'report.pdf',
        mimeType: 'application/pdf',
        fileSize: BigInt(512),
        storageProvider: StorageProvider.GOOGLE_DRIVE,
        uploadStatus: FileUploadStatus.UPLOADED,
      },
    });
    const individuallyRemoved = await prisma.documentFile.create({
      data: {
        documentId: created.body.id,
        ownerId: alice.id,
        originalFilename: 'removed-before-delete.pdf',
        mimeType: 'application/pdf',
        fileSize: BigInt(256),
        storageProvider: StorageProvider.GOOGLE_DRIVE,
        uploadStatus: FileUploadStatus.UPLOADED,
        deletedAt: new Date(Date.now() - 86_400_000),
      },
    });

    await del(`/documents/${created.body.id}`, alice.token).expect(200);

    await post(`/documents/${created.body.id}/restore`, bob.token).expect(404);
    await post(`/documents/${created.body.id}/restore`, admin.token).expect(404);

    const restored = await post(`/documents/${created.body.id}/restore`, alice.token).expect(201);
    expect(restored.body.status).toBe(DocumentStatus.DRAFT);
    expect(restored.body.deletedAt).toBeFalsy();
    expect(restored.body.content).toBe(validDocument.content);

    const detail = await get(`/documents/${created.body.id}`, alice.token).expect(200);
    expect(detail.body.id).toBe(created.body.id);

    const list = await get('/documents', alice.token).expect(200);
    expect(list.body.items.map((i: { id: string }) => i.id)).toContain(created.body.id);

    const bin = await get('/documents/deleted', alice.token).expect(200);
    expect(bin.body.items.map((i: { id: string }) => i.id)).not.toContain(created.body.id);

    const restoredFile = await prisma.documentFile.findUnique({ where: { id: file.id } });
    expect(restoredFile?.deletedAt).toBeFalsy();
    const untouchedFile = await prisma.documentFile.findUnique({
      where: { id: individuallyRemoved.id },
    });
    expect(untouchedFile?.deletedAt).toBeTruthy();

    const activeDocument = await post('/documents', alice.token, validDocument).expect(201);
    const restoreActive = await post(`/documents/${activeDocument.body.id}/restore`, alice.token);
    expect(restoreActive.status).toBe(404);
    expect(restoreActive.body.code).toBe('NOT_FOUND');

    await post('/documents/00000000-0000-0000-0000-000000000000/restore', alice.token).expect(404);
  });

  it('records non-sensitive audit entries for every document mutation', async () => {
    const { alice } = await createUsers();
    const created = await post('/documents', alice.token, validDocument).expect(201);
    await patch(`/documents/${created.body.id}`, alice.token, { content: 'AUDITED' }).expect(200);
    await del(`/documents/${created.body.id}`, alice.token).expect(200);
    await post(`/documents/${created.body.id}/restore`, alice.token).expect(201);

    for (const action of [
      'DOCUMENT_CREATED',
      'DOCUMENT_UPDATED',
      'DOCUMENT_DELETED',
      'DOCUMENT_RESTORED',
    ]) {
      const activity = await get(`/users/me/activity?action=${action}`, alice.token).expect(200);
      expect(activity.body.total).toBe(1);
      expect(activity.body.items[0].entityId).toBe(created.body.id);
    }

    const all = await get('/users/me/activity', alice.token).expect(200);
    const serialized = JSON.stringify(all.body);
    expect(serialized).not.toContain('CONFIDENTIAL BODY');
    expect(serialized).not.toContain('Quarterly report');
  });

  it('keeps existing read endpoints operational alongside mutations', async () => {
    const { alice } = await createUsers();
    const created = await post('/documents', alice.token, validDocument).expect(201);

    const list = await get('/documents?search=Quarterly', alice.token).expect(200);
    expect(list.body.total).toBe(1);

    const filtered = await get(
      `/documents?documentType=${DocumentType.INCOMING_LETTER}`,
      alice.token,
    ).expect(200);
    expect(filtered.body.total).toBe(1);

    const detail = await get(`/documents/${created.body.id}`, alice.token).expect(200);
    expect(detail.body.content).toBe(validDocument.content);

    await get(`/documents/${created.body.id}/files`, alice.token).expect(200);
    await get(`/documents/${created.body.id}/revisions`, alice.token).expect(200);

    const paged = await get('/documents?page=1&limit=10', alice.token).expect(200);
    expect(paged.body.page).toBe(1);
    expect(paged.body.limit).toBe(10);
  });
});
