import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JobStatus, UserRole } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as ExcelJS from 'exceljs';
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
  await prisma.googleDriveConnection.deleteMany();
  await prisma.session.deleteMany();
  await prisma.systemSetting.deleteMany();
  await prisma.user.deleteMany();
}

function binaryParser(
  res: NodeJS.ReadableStream,
  callback: (error: Error | null, body?: Buffer) => void,
) {
  const data: Buffer[] = [];
  res.on('data', (chunk: Buffer) => data.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(data)));
}

function buildImportWorkbook(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Dokumen');
  sheet.addRow([
    'Jenis Dokumen',
    'Nomor Dokumen',
    'Judul',
    'Perihal',
    'Pengirim',
    'Penerima',
    'Tanggal Dokumen',
    'Status',
  ]);
  sheet.addRow([
    'SURAT MASUK',
    'IMP-001',
    'Surat Impor Pertama',
    'Perihal pertama',
    'Pengirim A',
    'Penerima A',
    '2026-02-01',
    'AKTIF',
  ]);
  sheet.addRow([
    'LAINNYA',
    '',
    'Surat Impor Tanpa Nomor',
    '',
    '',
    '',
    '',
    '',
  ]);
  sheet.addRow(['SURAT MASUK', 'IMP-ERR', '', '', '', '', '', '']);
  sheet.addRow([
    'SURAT MASUK',
    'IMP-001',
    'Duplikat Dalam File',
    '',
    '',
    '',
    '',
    '',
  ]);
  sheet.addRow([
    'SURAT MASUK',
    'EXIST-001',
    'Duplikat Database',
    '',
    '',
    '',
    '',
    '',
  ]);
  return workbook.xlsx.writeBuffer().then((buffer) => Buffer.from(buffer));
}

describe('Phase 12 reports & Excel import/export (e2e)', () => {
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
  function post(path: string, token: string, body: object = {}) {
    return request(server)
      .post(`${API}${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }
  const incoming = {
    documentType: 'INCOMING_LETTER',
    documentNumber: 'EXIST-001',
    title: 'Surat Masuk Lama',
    subject: 'Arsip',
    content: 'Isi surat',
    senderName: 'Kantor A',
    recipientName: 'Kantor B',
    documentDate: '2026-01-10',
    receivedDate: '2026-01-11',
  };

  it('summarizes readable documents and respects date filters and ownership', async () => {
    const owner = await createUser('p12owner');
    const recipient = await createUser('p12recipient');
    const outsider = await createUser('p12outsider');

    const forwarded = await post('/documents', owner.token, incoming).expect(201);
    await post('/documents', owner.token, {
      ...incoming,
      documentType: 'OUTGOING_LETTER',
      documentNumber: 'OUT-001',
      title: 'Surat Keluar',
    }).expect(201);
    await post('/dispositions', owner.token, {
      documentId: forwarded.body.id,
      recipientUserIds: [recipient.id],
      dispositionType: 'FORWARD',
      instruction: 'Mohon ditindaklanjuti',
    }).expect(201);

    await get('/reports/summary').expect(401);

    const ownerSummary = await get('/reports/summary', owner.token).expect(200);
    expect(ownerSummary.body.total).toBe(2);
    expect(ownerSummary.body.byType.INCOMING_LETTER).toBe(1);
    expect(ownerSummary.body.byType.OUTGOING_LETTER).toBe(1);
    expect(ownerSummary.body.byStatus.DRAFT).toBe(2);
    expect(ownerSummary.body.recent).toHaveLength(2);

    const recipientSummary = await get('/reports/summary', recipient.token).expect(200);
    expect(recipientSummary.body.total).toBe(1);
    expect(recipientSummary.body.recent[0].id).toBe(forwarded.body.id);

    const outsideSummary = await get('/reports/summary', outsider.token).expect(200);
    expect(outsideSummary.body.total).toBe(0);

    const filtered = await get('/reports/summary?documentType=OUTGOING_LETTER', owner.token).expect(200);
    expect(filtered.body.total).toBe(1);
    expect(filtered.body.byType.OUTGOING_LETTER).toBe(1);

    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const futureSummary = await get(`/reports/summary?from=${future}`, owner.token).expect(200);
    expect(futureSummary.body.total).toBe(0);

    const invalidRange = await get(
      '/reports/summary?from=2026-05-10&to=2026-05-01',
      owner.token,
    ).expect(400);
    expect(invalidRange.body.code).toBe('REPORT_INVALID_RANGE');
  });

  it('creates export jobs, downloads a valid workbook, and enforces ownership', async () => {
    const owner = await createUser('p12exportowner');
    const outsider = await createUser('p12exportoutsider');
    await post('/documents', owner.token, incoming).expect(201);
    await post('/documents', owner.token, {
      ...incoming,
      documentType: 'INTERNAL_LETTER',
      documentNumber: 'INT-001',
      title: 'Surat Internal',
    }).expect(201);

    const created = await post('/export-jobs', owner.token, {}).expect(201);
    expect(created.body.status).toBe(JobStatus.COMPLETED);
    expect(created.body.resultMetadata.documentCount).toBe(2);
    const jobId = created.body.id as string;

    const download = await get(`/export-jobs/${jobId}/download`, owner.token)
      .buffer(true)
      .parse(binaryParser as never)
      .expect(200);
    expect(download.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      download.body as unknown as Parameters<typeof workbook.xlsx.load>[0],
    );
    const sheet = workbook.worksheets[0];
    expect(sheet.getCell('A1').value).toBe('Jenis Dokumen');
    expect(sheet.actualRowCount).toBe(3);

    const downloadAudit = await prisma.activityLog.findMany({
      where: { action: 'EXPORT_JOB_DOWNLOADED', entityId: jobId },
    });
    expect(downloadAudit).toHaveLength(1);
    expect(downloadAudit[0].actorId).toBe(owner.id);

    await get(`/export-jobs/${jobId}/download`, outsider.token).expect(404);
    expect(
      await prisma.activityLog.count({
        where: { action: 'EXPORT_JOB_DOWNLOADED', entityId: jobId },
      }),
    ).toBe(1);

    const filtered = await post('/export-jobs', owner.token, {
      documentType: 'INCOMING_LETTER',
    }).expect(201);
    expect(filtered.body.resultMetadata.documentCount).toBe(1);

    const pending = await prisma.exportJob.create({
      data: { ownerId: owner.id, status: JobStatus.PENDING, filename: 'pending.xlsx' },
    });
    const notReady = await get(`/export-jobs/${pending.id}/download`, owner.token).expect(409);
    expect(notReady.body.code).toBe('EXPORT_NOT_READY');
  });

  it('previews and commits Excel imports with duplicate and error detection', async () => {
    const owner = await createUser('p12importowner');
    const outsider = await createUser('p12importoutsider');
    await post('/documents', owner.token, incoming).expect(201);

    await request(server)
      .post(`${API}/import-jobs`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(400);

    const invalid = await request(server)
      .post(`${API}/import-jobs`)
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('file', Buffer.from('not an excel file'), {
        filename: 'broken.xlsx',
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      .expect(400);
    expect(invalid.body.code).toBe('IMPORT_INVALID_FILE');

    const workbook = await buildImportWorkbook();
    const preview = await request(server)
      .post(`${API}/import-jobs`)
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('file', workbook, {
        filename: 'import.xlsx',
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      .expect(201);

    expect(preview.body.totalRows).toBe(5);
    expect(preview.body.validRows).toBe(2);
    expect(preview.body.duplicateRows).toBe(2);
    expect(preview.body.errorRows).toBe(1);
    const statuses = preview.body.preview.map((row: { status: string }) => row.status);
    expect(statuses).toContain('VALID');
    expect(statuses).toContain('DUPLICATE');
    expect(statuses).toContain('ERROR');

    const jobId = preview.body.jobId as string;
    await post(`/import-jobs/${jobId}/commit`, outsider.token).expect(404);

    const commit = await post(`/import-jobs/${jobId}/commit`, owner.token, {}).expect(201);
    expect(commit.body.success).toBe(true);
    expect(commit.body.imported).toBe(2);
    expect(commit.body.totalRows).toBe(5);

    const stored = await prisma.importJob.findUnique({ where: { id: jobId } });
    expect(stored?.status).toBe(JobStatus.COMPLETED);
    expect((stored?.resultMetadata as { imported?: number })?.imported).toBe(2);

    const importedTitles = await prisma.document.findMany({
      where: {
        ownerId: owner.id,
        title: { in: ['Surat Impor Pertama', 'Surat Impor Tanpa Nomor'] },
      },
      select: { title: true, status: true, documentNumber: true },
    });
    expect(importedTitles).toHaveLength(2);
    expect(importedTitles.every((doc) => doc.status === 'ACTIVE' || doc.status === 'DRAFT')).toBe(
      true,
    );

    const again = await post(`/import-jobs/${jobId}/commit`, owner.token, {}).expect(409);
    expect(again.body.code).toBe('IMPORT_ALREADY_COMMITTED');
  });
});
