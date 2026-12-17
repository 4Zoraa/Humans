import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/interfaces';
import { SessionService } from '../auth/services';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

const admin: AuthUser = {
  id: 'admin-1',
  username: 'admin',
  role: 'ADMIN' as never,
  sessionId: 'session-1',
};

function createService(
  options: {
    retentionDays?: number;
    target?: Record<string, unknown>;
    otherAdmins?: number;
  } = {},
) {
  const tx = {
    user: {
      findUnique: jest.fn().mockResolvedValue(
        options.target ?? {
          id: 'target-1',
          username: 'bob',
          role: 'USER',
          accountStatus: 'ACTIVE',
          deletedAt: null,
        },
      ),
      count: jest.fn().mockResolvedValue(options.otherAdmins ?? 1),
      update: jest.fn().mockResolvedValue({}),
    },
    document: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    documentFile: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    disposition: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
  };
  const prisma = {
    $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
  } as unknown as PrismaService;
  const sessionService = {
    revokeAll: jest.fn().mockResolvedValue(0),
  } as unknown as SessionService;
  const audit = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
  const config = {
    get: jest.fn((key: string, fallback?: unknown) =>
      key === 'retention.accountRetentionDays'
        ? (options.retentionDays ?? fallback)
        : fallback,
    ),
  } as unknown as ConfigService;

  return {
    service: new UsersService(prisma, sessionService, audit, config),
    audit,
  };
}

describe('UsersService account retention', () => {
  it('reports the configured account retention window', async () => {
    const { service, audit } = createService({ retentionDays: 7 });

    const result = await service.adminDelete(admin, 'target-1');

    expect(result.retentionDays).toBe(7);
    expect(result.accountStatus).toBe('DELETED');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ retentionDays: 7 }),
      }),
    );
  });

  it('falls back to 30 days when no value is configured', async () => {
    const { service } = createService();
    const result = await service.adminDelete(admin, 'target-1');
    expect(result.retentionDays).toBe(30);
  });

  it('refuses to delete the administrator’s own account', async () => {
    const { service } = createService({
      target: {
        id: 'admin-1',
        username: 'admin',
        role: 'ADMIN',
        accountStatus: 'ACTIVE',
        deletedAt: null,
      },
    });
    await expect(service.adminDelete(admin, 'admin-1')).rejects.toThrow(
      'Administrators cannot delete their own account',
    );
  });

  it('protects the last active administrator', async () => {
    const { service } = createService({
      target: {
        id: 'target-1',
        username: 'admin2',
        role: 'ADMIN',
        accountStatus: 'ACTIVE',
        deletedAt: null,
      },
      otherAdmins: 0,
    });
    await expect(service.adminDelete(admin, 'target-1')).rejects.toThrow(
      'At least one active administrator must remain',
    );
  });
});
