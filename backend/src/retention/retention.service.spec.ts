import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { GoogleDriveService } from '../storage/google-drive.service';
import { RetentionService } from './retention.service';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function createService(options: { documentFindMany?: jest.Mock } = {}) {
  const prisma = {
    document: {
      findMany: options.documentFindMany ?? jest.fn().mockResolvedValue([]),
    },
    user: { findMany: jest.fn().mockResolvedValue([]) },
  } as unknown as PrismaService;
  const config = {
    get: jest.fn((key: string, fallback?: unknown) => {
      if (key === 'retention.schedulerEnabled') return true;
      if (key === 'retention.intervalMs') return 60_000;
      if (key === 'retention.shutdownTimeoutMs') return 5_000;
      if (key === 'retention.documentRetentionDays') return 30;
      if (key === 'retention.accountRetentionDays') return 30;
      return fallback;
    }),
  } as unknown as ConfigService;
  const audit = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
  const drive = {
    trashDocumentFile: jest.fn().mockResolvedValue(undefined),
  } as unknown as GoogleDriveService;
  return {
    service: new RetentionService(prisma, config, audit, drive),
    prisma,
  };
}

describe('RetentionService bounded shutdown', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('awaits an in-flight scheduled purge before shutdown completes', async () => {
    const pending = deferred<unknown>();
    const documentFindMany = jest.fn().mockReturnValue(pending.promise);
    const { service } = createService({ documentFindMany });

    service.onModuleInit();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(documentFindMany).toHaveBeenCalledTimes(1);

    let settled = false;
    const destroying = service.onModuleDestroy().then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    pending.resolve([]);
    await destroying;
    expect(settled).toBe(true);
  });

  it('stops waiting after the bounded timeout', async () => {
    const never = new Promise<unknown>(() => undefined);
    const { service } = createService({
      documentFindMany: jest.fn().mockReturnValue(never),
    });

    service.onModuleInit();
    await jest.advanceTimersByTimeAsync(60_000);

    let settled = false;
    const destroying = service.onModuleDestroy().then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    await jest.advanceTimersByTimeAsync(5_000);
    await destroying;
    expect(settled).toBe(true);
  });

  it('clears the scheduler timer so no further purge starts', async () => {
    const documentFindMany = jest.fn().mockResolvedValue([]);
    const { service } = createService({ documentFindMany });

    service.onModuleInit();
    await service.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(180_000);

    expect(documentFindMany).not.toHaveBeenCalled();
  });

  it('is a no-op when no purge is in flight', async () => {
    const { service } = createService();
    await expect(service.onModuleDestroy()).resolves.toBeUndefined();
  });
});
