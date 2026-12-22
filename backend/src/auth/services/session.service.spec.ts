import { AccountStatus, Prisma, Session } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SessionService, REFRESH_GRACE_MS } from './session.service';
import { TokenService } from './token.service';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function baseSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'old-session',
    userId: 'user-1',
    tokenHash: 'old-hash',
    tokenFamily: 'family-1',
    rememberMe: false,
    userAgent: null,
    ipAddress: null,
    deviceName: null,
    expiresAt: new Date(NOW.getTime() + 86_400_000),
    familyExpiresAt: new Date(NOW.getTime() + 86_400_000),
    revokedAt: NOW,
    revokedReason: 'ROTATED',
    replacedByTokenId: 'new-session',
    createdAt: new Date(NOW.getTime() - 10_000),
    updatedAt: NOW,
    ...overrides,
  };
}

type Successor = Session & { user: { accountStatus: AccountStatus; deletedAt: Date | null } };

function successor(overrides: Partial<Successor> = {}): Successor {
  return {
    ...baseSession({
      id: 'new-session',
      tokenHash: 'new-hash',
      revokedAt: null,
      revokedReason: null,
      replacedByTokenId: null,
    }),
    user: { accountStatus: AccountStatus.ACTIVE, deletedAt: null },
    ...overrides,
  };
}

function createService(successorValue: Successor | null = successor()) {
  const prisma = {
    session: {
      findUnique: jest.fn().mockResolvedValue(successorValue),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const service = new SessionService(
    prisma as unknown as PrismaService,
    {} as TokenService,
  );
  return { service, prisma };
}

function at(ms: number): void {
  jest.setSystemTime(new Date(NOW.getTime() + ms));
}

describe('SessionService.resolveRefreshGrace', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('has a hard-coded seven second window', () => {
    expect(REFRESH_GRACE_MS).toBe(7_000);
  });

  it.each([0, 6_999, 7_000])('accepts a rotation %i ms old', async (age) => {
    const { service } = createService();
    at(age);

    await expect(service.resolveRefreshGrace(baseSession())).resolves.toMatchObject({
      id: 'new-session',
    });
  });

  it('rejects a rotation older than the window', async () => {
    const { service } = createService();
    at(7_001);

    await expect(service.resolveRefreshGrace(baseSession())).resolves.toBeNull();
  });

  it.each([
    'LOGOUT',
    'LOGOUT_ALL',
    'EXPIRED',
    'REUSE_DETECTED',
    'PASSWORD_CHANGED',
    'ADMIN_RESET',
    'ACCOUNT_DISABLED',
    'ACCOUNT_DELETED',
  ])('rejects the non-rotated revocation reason %s', async (reason) => {
    const { service } = createService();

    await expect(
      service.resolveRefreshGrace(baseSession({ revokedReason: reason })),
    ).resolves.toBeNull();
  });

  it('rejects a session without a revocation timestamp', async () => {
    const { service } = createService();

    await expect(
      service.resolveRefreshGrace(baseSession({ revokedAt: null })),
    ).resolves.toBeNull();
  });

  it('rejects a rotation without a successor reference', async () => {
    const { service } = createService();

    await expect(
      service.resolveRefreshGrace(baseSession({ replacedByTokenId: null })),
    ).resolves.toBeNull();
  });

  it('rejects a missing successor', async () => {
    const { service } = createService(null);

    await expect(service.resolveRefreshGrace(baseSession())).resolves.toBeNull();
  });

  it('rejects a revoked successor', async () => {
    const { service } = createService(successor({ revokedAt: NOW }));

    await expect(service.resolveRefreshGrace(baseSession())).resolves.toBeNull();
  });

  it('rejects an expired successor', async () => {
    const { service } = createService(
      successor({ expiresAt: new Date(NOW.getTime() - 1) }),
    );

    await expect(service.resolveRefreshGrace(baseSession())).resolves.toBeNull();
  });

  it('rejects a successor whose family has expired', async () => {
    const { service } = createService(
      successor({ familyExpiresAt: new Date(NOW.getTime() - 1) }),
    );

    await expect(service.resolveRefreshGrace(baseSession())).resolves.toBeNull();
  });

  it('rejects a successor from a different token family', async () => {
    const { service } = createService(successor({ tokenFamily: 'other-family' }));

    await expect(service.resolveRefreshGrace(baseSession())).resolves.toBeNull();
  });

  it('rejects a successor whose user is not active', async () => {
    const { service } = createService(
      successor({
        user: { accountStatus: AccountStatus.DISABLED, deletedAt: null },
      }),
    );

    await expect(service.resolveRefreshGrace(baseSession())).resolves.toBeNull();
  });

  it('rejects a successor whose user is deleted', async () => {
    const { service } = createService(
      successor({
        user: { accountStatus: AccountStatus.ACTIVE, deletedAt: NOW },
      }),
    );

    await expect(service.resolveRefreshGrace(baseSession())).resolves.toBeNull();
  });

  it('performs no session create or update during grace', async () => {
    const { service, prisma } = createService();

    await service.resolveRefreshGrace(baseSession());

    expect(prisma.session.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.session.create).not.toHaveBeenCalled();
    expect(prisma.session.updateMany).not.toHaveBeenCalled();
  });
});

describe('SessionService.revokeAll', () => {
  it('uses the supplied transaction client', async () => {
    const { service, prisma } = createService();
    const tx = {
      session: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };

    const count = await service.revokeAll(
      'user-1',
      'PASSWORD_CHANGED',
      'keep-session',
      tx as unknown as Prisma.TransactionClient,
    );

    expect(count).toBe(2);
    expect(tx.session.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', revokedAt: null, id: { not: 'keep-session' } },
      data: { revokedAt: expect.any(Date), revokedReason: 'PASSWORD_CHANGED' },
    });
    expect(prisma.session.updateMany).not.toHaveBeenCalled();
  });

  it('defaults to the injected Prisma client', async () => {
    const { service, prisma } = createService();
    prisma.session.updateMany.mockResolvedValue({ count: 1 });

    const count = await service.revokeAll('user-1', 'ADMIN_RESET');

    expect(count).toBe(1);
    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', revokedAt: null },
      data: { revokedAt: expect.any(Date), revokedReason: 'ADMIN_RESET' },
    });
  });
});
