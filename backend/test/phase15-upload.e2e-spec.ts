import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentType, UserRole } from '@prisma/client';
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

const PDF = Buffer.from('%PDF-1.7\nbody', 'ascii');
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('png-data'),
]);
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);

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

describe('Upload validation & limits (Phase 15 e2e)', () => {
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
    process.env.THROTTLE_UPLOAD_LIMIT = '10000';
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

  function post(path: string, token: string, body: object = {}) {
    return request(server)
      .post(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  async function createDocument(token: string) {
    const created = await post('/documents', token, {
      documentType: DocumentType.INCOMING_LETTER,
      title: 'Upload document',
      content: 'Body',
    }).expect(201);
    return created.body.id as string;
  }

  async function connectDrive(adminToken: string) {
    const started = await post('/storage/google/connect', adminToken).expect(201);
    const state = new URL(started.body.url).searchParams.get('state');
    await request(server)
      .get(`${API}/storage/google/callback`)
      .query({ code: 'valid-code', state: state as string })
      .expect(302);
  }

  function upload(
    documentId: string,
    token: string,
    options: { buffer: Buffer; filename: string; contentType: string },
  ) {
    return request(server)
      .post(`${API}/documents/${documentId}/files`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', options.buffer, {
        filename: options.filename,
        contentType: options.contentType,
      });
  }

  async function setupUploadContext() {
    const alice = await createUser('alice');
    const admin = await createUser('admin', UserRole.ADMIN);
    await connectDrive(admin.token);
    const documentId = await createDocument(alice.token);
    return { alice, admin, documentId };
  }

  it('accepts consistent extension, MIME type, and magic-byte combinations', async () => {
    const { alice, documentId } = await setupUploadContext();

    const pdf = await upload(documentId, alice.token, {
      buffer: PDF,
      filename: 'surat.pdf',
      contentType: 'application/pdf',
    }).expect(201);
    expect(pdf.body.originalFilename).toBe('surat.pdf');
    expect(pdf.body.mimeType).toBe('application/pdf');
    expect(pdf.body.uploadStatus).toBe('UPLOADED');

    const png = await upload(documentId, alice.token, {
      buffer: PNG,
      filename: 'scan.png',
      contentType: 'image/png',
    }).expect(201);
    expect(png.body.mimeType).toBe('image/png');

    const txt = await upload(documentId, alice.token, {
      buffer: Buffer.from('hello world', 'utf8'),
      filename: 'catatan.txt',
      contentType: 'text/plain',
    }).expect(201);
    expect(txt.body.mimeType).toBe('text/plain');

    const csv = await upload(documentId, alice.token, {
      buffer: Buffer.from('a,b\n1,2', 'utf8'),
      filename: 'data.csv',
      contentType: 'text/csv',
    }).expect(201);
    expect(csv.body.mimeType).toBe('text/csv');

    const docx = await upload(documentId, alice.token, {
      buffer: ZIP,
      filename: 'draft.docx',
      contentType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }).expect(201);
    expect(docx.body.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );

    expect(await prisma.documentFile.count()).toBe(5);
  });

  it('rejects disallowed extensions and writes nothing', async () => {
    const { alice, documentId } = await setupUploadContext();

    const result = await upload(documentId, alice.token, {
      buffer: Buffer.from('MZ executable', 'utf8'),
      filename: 'malware.exe',
      contentType: 'application/octet-stream',
    });
    expect(result.status).toBe(400);
    expect(result.body.code).toBe('INVALID_FILE_TYPE');
    expect(await prisma.documentFile.count()).toBe(0);
    expect(
      await prisma.activityLog.count({ where: { action: 'FILE_UPLOADED' } }),
    ).toBe(0);
  });

  it('rejects MIME spoofing (extension vs declared type mismatch)', async () => {
    const { alice, documentId } = await setupUploadContext();

    const result = await upload(documentId, alice.token, {
      buffer: PDF,
      filename: 'surat.pdf',
      contentType: 'text/plain',
    });
    expect(result.status).toBe(400);
    expect(result.body.code).toBe('FILE_TYPE_MISMATCH');
    expect(await prisma.documentFile.count()).toBe(0);
  });

  it('rejects invalid magic bytes and creates no partial Drive/DB state', async () => {
    const { alice, documentId } = await setupUploadContext();

    const result = await upload(documentId, alice.token, {
      buffer: Buffer.from('this is definitely not a png', 'utf8'),
      filename: 'fake.png',
      contentType: 'image/png',
    });
    expect(result.status).toBe(400);
    expect(result.body.code).toBe('INVALID_FILE_CONTENT');
    expect(await prisma.documentFile.count()).toBe(0);
    expect(
      await prisma.activityLog.count({ where: { action: 'FILE_UPLOADED' } }),
    ).toBe(0);

    // Low-level cleanup: the rejected upload never reached Drive, so the next
    // accepted upload is the very first object the fake Drive has seen.
    const ok = await upload(documentId, alice.token, {
      buffer: Buffer.from('ok', 'utf8'),
      filename: 'ok.txt',
      contentType: 'text/plain',
    }).expect(201);
    const stored = await prisma.documentFile.findUnique({ where: { id: ok.body.id } });
    expect(stored?.externalFileId).toBe('fake-drive-file-1');
  });

  it('enforces the existing max upload size limit', async () => {
    const { alice, documentId } = await setupUploadContext();

    const result = await upload(documentId, alice.token, {
      buffer: Buffer.from('x'.repeat(2048), 'utf8'),
      filename: 'besar.txt',
      contentType: 'text/plain',
    });
    expect(result.status).toBe(413);
    expect(result.body.code).toBe('FILE_TOO_LARGE');
    expect(await prisma.documentFile.count()).toBe(0);
  });

  it('rejects unexpected multipart fields and excess parts', async () => {
    const { alice, documentId } = await setupUploadContext();

    const wrongFileField = await request(server)
      .post(`${API}/documents/${documentId}/files`)
      .set('Authorization', `Bearer ${alice.token}`)
      .attach('berkas', PDF, {
        filename: 'surat.pdf',
        contentType: 'application/pdf',
      });
    expect(wrongFileField.status).toBe(400);
    expect(await prisma.documentFile.count()).toBe(0);

    const tooManyFields = request(server)
      .post(`${API}/documents/${documentId}/files`)
      .set('Authorization', `Bearer ${alice.token}`);
    for (let i = 0; i < 6; i += 1) {
      tooManyFields.field(`field-${i}`, 'x');
    }
    const result = await tooManyFields.attach('file', PDF, {
      filename: 'surat.pdf',
      contentType: 'application/pdf',
    });
    expect(result.status).toBe(400);
    expect(await prisma.documentFile.count()).toBe(0);
  });

  it('applies upload rate limiting with a consistent error response', async () => {
    const { alice, documentId } = await setupUploadContext();
    const previousLimit = process.env.THROTTLE_UPLOAD_LIMIT;
    process.env.THROTTLE_UPLOAD_LIMIT = '1';
    try {
      const results = [];
      for (let i = 0; i < 3; i += 1) {
        results.push(
          await upload(documentId, alice.token, {
            buffer: Buffer.from('rate limited body', 'utf8'),
            filename: `rate-${i}.txt`,
            contentType: 'text/plain',
          }),
        );
      }
      const limited = results.filter((response) => response.status === 429);
      expect(limited.length).toBeGreaterThan(0);
      expect(limited[0].body.code).toBe('RATE_LIMITED');
      expect(await prisma.documentFile.count()).toBeLessThan(3);
    } finally {
      process.env.THROTTLE_UPLOAD_LIMIT = previousLimit ?? '10000';
    }
  });

  it('preserves the existing upload workflow regressions', async () => {
    const alice = await createUser('alice');
    const admin = await createUser('admin', UserRole.ADMIN);
    const documentId = await createDocument(alice.token);

    // Missing file.
    const missing = await request(server)
      .post(`${API}/documents/${documentId}/files`)
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(400);
    expect(missing.body.code).toBe('FILE_REQUIRED');

    // Drive not connected: valid file still yields the documented 409 before
    // any row is created.
    const notConnected = await upload(documentId, alice.token, {
      buffer: Buffer.from('hello world', 'utf8'),
      filename: 'catatan.txt',
      contentType: 'text/plain',
    });
    expect(notConnected.status).toBe(409);
    expect(notConnected.body.code).toBe('DRIVE_NOT_CONNECTED');
    expect(await prisma.documentFile.count()).toBe(0);

    // Ownership is still enforced before validation.
    await connectDrive(admin.token);
    const bob = await createUser('bob');
    const denied = await upload(documentId, bob.token, {
      buffer: Buffer.from('hello world', 'utf8'),
      filename: 'catatan.txt',
      contentType: 'text/plain',
    });
    expect(denied.status).toBe(404);
    expect(denied.body.code).toBe('NOT_FOUND');
  });
});
