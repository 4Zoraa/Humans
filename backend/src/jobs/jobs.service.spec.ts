import { HttpException } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { ResourcePolicyService } from '../access-control/resource-policy.service';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/interfaces';
import { ExcelService } from '../excel/excel.service';
import { PrismaService } from '../prisma/prisma.service';
import { JobsService } from './jobs.service';

const user = { id: 'user-1', username: 'alice', role: 'USER' } as unknown as AuthUser;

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

function buildHarness(jobOverrides: Record<string, unknown> = {}) {
  const job = {
    id: 'job-1',
    ownerId: user.id,
    status: JobStatus.PENDING,
    filename: 'import.xlsx',
    resultMetadata: {
      totalRows: 2,
      validRows: 2,
      duplicateRows: 0,
      errorRows: 0,
      rows: [
        importRow({ documentNumber: 'A-1', title: 'First' }),
        importRow({ documentNumber: 'A-2', title: 'Second' }),
      ],
      preview: [],
    },
    ...jobOverrides,
  };

  const tx = {
    document: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
    importJob: { update: jest.fn().mockResolvedValue({ ...job, status: JobStatus.COMPLETED }) },
  };

  const prisma = {
    document: { findMany: jest.fn().mockResolvedValue([]) },
    importJob: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    $transaction: jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };

  const policy = { getOwnedImportJob: jest.fn().mockResolvedValue(job) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };

  const service = new JobsService(
    prisma as unknown as PrismaService,
    policy as unknown as ResourcePolicyService,
    audit as unknown as AuditService,
    {} as unknown as ExcelService,
  );

  return { service, prisma, tx, policy, audit, job };
}

function expectHttpError(error: unknown, status: number, code: string) {
  expect(error).toBeInstanceOf(HttpException);
  const httpError = error as HttpException;
  expect(httpError.getStatus()).toBe(status);
  expect(httpError.getResponse()).toMatchObject({ code });
}

describe('JobsService import commit concurrency', () => {
  it('atomically claims a pending job and commits it in one transaction', async () => {
    const { service, prisma, tx, audit, job } = buildHarness();

    const result = await service.commitImport(user, job.id);

    expect(prisma.importJob.updateMany).toHaveBeenCalledWith({
      where: { id: job.id, ownerId: user.id, status: JobStatus.PENDING },
      data: { status: JobStatus.PROCESSING },
    });
    expect(tx.document.createMany).toHaveBeenCalledTimes(1);
    expect(tx.importJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: job.id },
        data: expect.objectContaining({ status: JobStatus.COMPLETED }),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'IMPORT_JOB_COMMITTED', entityId: job.id }),
      tx,
    );
    expect(result).toMatchObject({
      success: true,
      jobId: job.id,
      status: JobStatus.COMPLETED,
      imported: 2,
    });
  });

  it('rejects a worker whose conditional claim matched zero rows', async () => {
    const { service, prisma, tx, job } = buildHarness();
    prisma.importJob.updateMany.mockResolvedValueOnce({ count: 0 });

    const error = await service.commitImport(user, job.id).catch((err) => err);

    expectHttpError(error, 409, 'IMPORT_ALREADY_COMMITTED');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.document.createMany).not.toHaveBeenCalled();
    expect(prisma.importJob.updateMany).toHaveBeenCalledTimes(1);
  });

  it('refuses jobs that are no longer pending before attempting a claim', async () => {
    const { service, prisma, job } = buildHarness({ status: JobStatus.PROCESSING });

    const error = await service.commitImport(user, job.id).catch((err) => err);

    expectHttpError(error, 409, 'IMPORT_ALREADY_COMMITTED');
    expect(prisma.importJob.updateMany).not.toHaveBeenCalled();
  });

  it('marks the job FAILED and rolls back when processing throws', async () => {
    const { service, prisma, tx, audit, job } = buildHarness();
    prisma.importJob.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    tx.document.createMany.mockRejectedValueOnce(new Error('insert failed'));

    const error = await service.commitImport(user, job.id).catch((err) => err);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('insert failed');
    expect(tx.importJob.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
    expect(prisma.importJob.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: job.id, status: JobStatus.PROCESSING },
      data: expect.objectContaining({ status: JobStatus.FAILED }),
    });
  });

  it('allows only one of two concurrent workers to process the same job', async () => {
    const { service, prisma, tx, job } = buildHarness();
    let claimed = false;
    prisma.importJob.updateMany.mockImplementation(async ({ where }) => {
      if (where.status === JobStatus.PENDING) {
        if (claimed) return { count: 0 };
        claimed = true;
        return { count: 1 };
      }
      return { count: 1 };
    });

    const results = await Promise.allSettled([
      service.commitImport(user, job.id),
      service.commitImport(user, job.id),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expectHttpError(
      (rejected[0] as PromiseRejectedResult).reason,
      409,
      'IMPORT_ALREADY_COMMITTED',
    );
    expect(tx.document.createMany).toHaveBeenCalledTimes(1);
  });
});
