import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JobStatus, UserRole } from '@prisma/client';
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
