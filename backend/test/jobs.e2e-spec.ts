import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JobStatus, UserRole } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import * as zlib from 'zlib';
import { AppModule } from '../src/app.module';
import { LoginThrottleService } from '../src/auth/services';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { ExcelService } from '../src/excel/excel.service';
import { MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES } from '../src/excel/xlsx-archive-guard';
import { PrismaService } from '../src/prisma';
import { resetDatabase } from './db-reset';

const API = '/api/v1';
const password = 'Password1234';

interface ZipEntry {
  name: string;
  data?: Buffer;
  method?: number;
  uncompressedSize?: number;
  compressedSize?: number;
}

/** Builds a ZIP archive for validation tests (stored unless a method is given). */
function buildZip(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const data = entry.data ?? Buffer.alloc(0);
    const method = entry.method ?? 0;
    const compressedSize = entry.compressedSize ?? data.length;
    const uncompressedSize = entry.uncompressedSize ?? data.length;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(compressedSize, 18);
    local.writeUInt32LE(uncompressedSize, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(compressedSize, 20);
    central.writeUInt32LE(uncompressedSize, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);

    offset += local.length + name.length + data.length;
  }

  const central = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, central, eocd]);
}

describe('Import and export job mutations (Phase 7 e2e)', () => {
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

  async function seedJobs(ownerId: string) {
    const importJob = await prisma.importJob.create({
      data: { ownerId, status: JobStatus.COMPLETED, filename: 'alice-import.xlsx' },
    });
    const exportJob = await prisma.exportJob.create({
      data: { ownerId, status: JobStatus.PENDING, filename: 'alice-export.csv' },
    });
    return { importJob, exportJob };
  }

  it('rejects unauthenticated job mutations', async () => {
    const id = '00000000-0000-0000-0000-000000000000';
    await request(server).delete(`${API}/import-jobs/${id}`).expect(401);
    await request(server).delete(`${API}/export-jobs/${id}`).expect(401);
  });

  it('lets the owner delete their own import and export jobs', async () => {
    const { alice } = await createUsers();
    const { importJob, exportJob } = await seedJobs(alice.id);

    const importList = await get('/import-jobs', alice.token).expect(200);
    expect(importList.body.items.map((i: { id: string }) => i.id)).toContain(importJob.id);

    const removedImport = await del(`/import-jobs/${importJob.id}`, alice.token).expect(200);
    expect(removedImport.body.success).toBe(true);
    expect(removedImport.body.id).toBe(importJob.id);

    const removedExport = await del(`/export-jobs/${exportJob.id}`, alice.token).expect(200);
    expect(removedExport.body.success).toBe(true);

    expect(await prisma.importJob.findUnique({ where: { id: importJob.id } })).toBeNull();
    expect(await prisma.exportJob.findUnique({ where: { id: exportJob.id } })).toBeNull();

    const afterImport = await get('/import-jobs', alice.token).expect(200);
    expect(afterImport.body.items).toEqual([]);
    const afterExport = await get('/export-jobs', alice.token).expect(200);
    expect(afterExport.body.items).toEqual([]);

    await del(`/import-jobs/${importJob.id}`, alice.token).expect(404);
    await del(`/export-jobs/${exportJob.id}`, alice.token).expect(404);
  });

  it('blocks job deletion across users and for administrators', async () => {
    const { alice, bob, admin } = await createUsers();
    const { importJob, exportJob } = await seedJobs(alice.id);

    const importByBob = await del(`/import-jobs/${importJob.id}`, bob.token);
    expect(importByBob.status).toBe(404);
    expect(importByBob.body.code).toBe('NOT_FOUND');

    const exportByBob = await del(`/export-jobs/${exportJob.id}`, bob.token);
    expect(exportByBob.status).toBe(404);

    const importByAdmin = await del(`/import-jobs/${importJob.id}`, admin.token);
    expect(importByAdmin.status).toBe(404);
    expect(importByAdmin.body.code).toBe('NOT_FOUND');

    const exportByAdmin = await del(`/export-jobs/${exportJob.id}`, admin.token);
    expect(exportByAdmin.status).toBe(404);

    await del('/import-jobs/00000000-0000-0000-0000-000000000000', alice.token).expect(404);
    await del('/export-jobs/00000000-0000-0000-0000-000000000000', alice.token).expect(404);

    expect(await prisma.importJob.findUnique({ where: { id: importJob.id } })).not.toBeNull();
    expect(await prisma.exportJob.findUnique({ where: { id: exportJob.id } })).not.toBeNull();
  });

  it('keeps existing job read endpoints operational', async () => {
    const { alice } = await createUsers();
    const { importJob, exportJob } = await seedJobs(alice.id);

    const importDetail = await get(`/import-jobs/${importJob.id}`, alice.token).expect(200);
    expect(importDetail.body.filename).toBe('alice-import.xlsx');

    const exportDetail = await get(`/export-jobs/${exportJob.id}`, alice.token).expect(200);
    expect(exportDetail.body.status).toBe(JobStatus.PENDING);

    const paged = await get('/import-jobs?page=1&limit=10', alice.token).expect(200);
    expect(paged.body.total).toBe(1);
    expect(paged.body.page).toBe(1);
  });

  function importPreview(token: string, file: Buffer, filename: string) {
    return request(server)
      .post(`${API}/import-jobs`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', file, filename);
  }

  it('accepts a normal XLSX import', async () => {
    const { alice } = await createUsers();
    const excel = app.get(ExcelService);
    const workbook = await excel.buildDocumentWorkbook([
      {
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
      },
    ]);

    const accepted = await importPreview(alice.token, workbook, 'normal.xlsx').expect(201);
    expect(accepted.body.jobId).toBeTruthy();
    expect(accepted.body.validRows).toBe(1);
    expect(await prisma.importJob.count()).toBe(1);
  });

  it('rejects unreadable or oversized-archive XLSX without creating jobs', async () => {
    const { alice } = await createUsers();

    const malformed = await importPreview(
      alice.token,
      Buffer.from('this is not a zip archive'),
      'broken.xlsx',
    ).expect(400);
    expect(malformed.body.code).toBe('IMPORT_INVALID_FILE');

    const bomb = buildZip([
      {
        name: 'xl/worksheets/sheet1.xml',
        data: Buffer.from('a'),
        compressedSize: 1,
        uncompressedSize: MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES + 1,
      },
    ]);
    const rejected = await importPreview(alice.token, bomb, 'bomb.xlsx').expect(400);
    expect(rejected.body.code).toBe('IMPORT_INVALID_FILE');

    expect(await prisma.importJob.count()).toBe(0);
  });

  it('rejects a deflate bomb with lying metadata and keeps serving requests', async () => {
    const { alice } = await createUsers();

    // ~32 MiB of zeros compresses to a few KiB; the central directory claims
    // one byte, so only bounded inflation can stop the expansion.
    const deflated = zlib.deflateRawSync(Buffer.alloc(32 * 1024 * 1024));
    const lyingBomb = buildZip([
      {
        name: 'xl/worksheets/sheet1.xml',
        data: deflated,
        method: 8,
        compressedSize: deflated.length,
        uncompressedSize: 1,
      },
    ]);

    const rejected = await importPreview(alice.token, lyingBomb, 'lying-bomb.xlsx').expect(400);
    expect(rejected.body.code).toBe('IMPORT_INVALID_FILE');
    expect(await prisma.importJob.count()).toBe(0);

    // The backend must still be alive and able to process a valid workbook.
    await get('/users/me', alice.token).expect(200);
    const excel = app.get(ExcelService);
    const workbook = await excel.buildDocumentWorkbook([
      {
        documentType: 'INCOMING_LETTER',
        documentNumber: null,
        title: 'After bomb',
        subject: null,
        description: null,
        content: null,
        senderName: null,
        recipientName: null,
        documentDate: null,
        receivedDate: null,
        status: 'ACTIVE',
      },
    ]);
    await importPreview(alice.token, workbook, 'after-bomb.xlsx').expect(201);
    expect(await prisma.importJob.count()).toBe(1);
  });

  it('keeps the 1000-row import limit', async () => {
    const { alice } = await createUsers();
    const excel = app.get(ExcelService);
    const workbook = await excel.buildDocumentWorkbook(
      Array.from({ length: 1001 }, (_, index) => ({
        documentType: 'INCOMING_LETTER',
        documentNumber: null,
        title: `Row ${index + 1}`,
        subject: null,
        description: null,
        content: null,
        senderName: null,
        recipientName: null,
        documentDate: null,
        receivedDate: null,
        status: 'ACTIVE',
      })),
    );

    const rejected = await importPreview(alice.token, workbook, 'too-many.xlsx').expect(400);
    expect(rejected.body.code).toBe('IMPORT_TOO_MANY_ROWS');
    expect(await prisma.importJob.count()).toBe(0);
  });

  it('audits job deletions', async () => {
    const { alice } = await createUsers();
    const { importJob, exportJob } = await seedJobs(alice.id);

    await del(`/import-jobs/${importJob.id}`, alice.token).expect(200);
    await del(`/export-jobs/${exportJob.id}`, alice.token).expect(200);

    const importAudit = await get(
      '/users/me/activity?action=IMPORT_JOB_DELETED',
      alice.token,
    ).expect(200);
    expect(importAudit.body.total).toBe(1);
    expect(importAudit.body.items[0].entityId).toBe(importJob.id);

    const exportAudit = await get(
      '/users/me/activity?action=EXPORT_JOB_DELETED',
      alice.token,
    ).expect(200);
    expect(exportAudit.body.total).toBe(1);
    expect(exportAudit.body.items[0].entityId).toBe(exportJob.id);
  });
});
