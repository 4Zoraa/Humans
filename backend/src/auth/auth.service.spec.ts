import { HttpException } from '@nestjs/common';
import { AccountStatus, UserRole } from '@prisma/client';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { AuthUser } from './interfaces';
import { SessionService } from './services/session.service';
import { TokenService } from './services/token.service';

interface FakeUser {
  id: string;
  username: string;
  passwordHash: string;
  role: UserRole;
  accountStatus: AccountStatus;
  deletedAt: Date | null;
}

interface FakeSession {
  id: string;
  userId: string;
  revokedAt: Date | null;
  revokedReason: string | null;
}

interface FakeResetToken {
  id: string;
  userId: string;
  tokenHash: string;
  usedAt: Date | null;
  expiresAt: Date;
  createdById: string | null;
}

interface FakeState {
  users: FakeUser[];
  sessions: FakeSession[];
  resetTokens: FakeResetToken[];
}

function createFakePrisma(seed: Partial<FakeState> = {}) {
  let committed: FakeState = {
    users: seed.users ?? [],
    sessions: seed.sessions ?? [],
    resetTokens: seed.resetTokens ?? [],
  };
  let working: FakeState | null = null;
  let sessionRevokeError: Error | null = null;
  let lastTx: unknown = null;

  const active = (): FakeState => working ?? committed;

  const user = {
    findUnique: jest.fn(async ({ where }: { where: { id?: string; username?: string } }) => {
      return (
        active().users.find(
          (item) =>
            (where.id === undefined || item.id === where.id) &&
            (where.username === undefined || item.username === where.username),
        ) ?? null
      );
    }),
    updateMany: jest.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string; passwordHash?: string };
        data: { passwordHash: string };
      }) => {
        const matches = active().users.filter(
          (item) =>
            item.id === where.id &&
            (where.passwordHash === undefined || item.passwordHash === where.passwordHash),
        );
        matches.forEach((item) => Object.assign(item, data));
        return { count: matches.length };
      },
    ),
    update: jest.fn(
      async ({ where, data }: { where: { id: string }; data: { passwordHash: string } }) => {
        const item = active().users.find((candidate) => candidate.id === where.id);
        if (!item) {
          throw new Error('user not found');
        }
        Object.assign(item, data);
        return item;
      },
    ),
  };

  const session = {
    updateMany: jest.fn(
      async ({
        where,
        data,
      }: {
        where: { userId: string; revokedAt: null; id?: { not: string } };
        data: { revokedAt: Date; revokedReason: string };
      }) => {
        if (sessionRevokeError) {
          throw sessionRevokeError;
        }
        const matches = active().sessions.filter(
          (item) =>
            item.userId === where.userId &&
            item.revokedAt === null &&
            (!where.id?.not || item.id !== where.id.not),
        );
        matches.forEach((item) => Object.assign(item, data));
        return { count: matches.length };
      },
    ),
  };

  const passwordResetToken = {
    findUnique: jest.fn(async ({ where }: { where: { tokenHash: string } }) => {
      const token = active().resetTokens.find((item) => item.tokenHash === where.tokenHash);
      if (!token) {
        return null;
      }
      return { ...token, user: active().users.find((item) => item.id === token.userId) };
    }),
    updateMany: jest.fn(
      async ({
        where,
        data,
      }: {
        where: {
          id?: string;
          userId?: string;
          usedAt?: null;
          expiresAt?: { gt: Date };
        };
        data: { usedAt: Date };
      }) => {
        const matches = active().resetTokens.filter(
          (token) =>
            (where.id === undefined || token.id === where.id) &&
            (where.userId === undefined || token.userId === where.userId) &&
            (where.usedAt === undefined || token.usedAt === null) &&
            (where.expiresAt?.gt === undefined || token.expiresAt > where.expiresAt.gt),
        );
        matches.forEach((token) => Object.assign(token, data));
        return { count: matches.length };
      },
    ),
    create: jest.fn(async ({ data }: { data: Omit<FakeResetToken, 'id' | 'usedAt'> }) => {
      const token: FakeResetToken = {
        id: `reset-${active().resetTokens.length + 1}`,
        usedAt: null,
        ...data,
      };
      active().resetTokens.push(token);
      return token;
    }),
  };

  const txClient = { user, session, passwordResetToken };

  const prisma = {
    ...txClient,
    $transaction: jest.fn(async (callback: (tx: typeof txClient) => Promise<unknown>) => {
      working = structuredClone(committed);
      lastTx = txClient;
      try {
        const result = await callback(txClient);
        committed = working!;
        return result;
      } finally {
        working = null;
      }
    }),
  };

  return {
    prisma,
    getState: (): FakeState => committed,
    getLastTx: (): unknown => lastTx,
    setSessionRevokeError: (error: Error | null): void => {
      sessionRevokeError = error;
    },
  };
}

function seedState(): Partial<FakeState> {
  return {
    users: [
      {
        id: 'u1',
        username: 'alice',
        passwordHash: 'alice-hash',
        role: UserRole.USER,
        accountStatus: AccountStatus.ACTIVE,
        deletedAt: null,
      },
      {
        id: 'u2',
        username: 'bob',
        passwordHash: 'bob-hash',
        role: UserRole.USER,
        accountStatus: AccountStatus.ACTIVE,
        deletedAt: null,
      },
    ],
    sessions: [
      { id: 's-current', userId: 'u1', revokedAt: null, revokedReason: null },
      { id: 's-other', userId: 'u1', revokedAt: null, revokedReason: null },
      { id: 's-bob', userId: 'u2', revokedAt: null, revokedReason: null },
    ],
    resetTokens: [],
  };
}

function createAuthService(seed: Partial<FakeState> = seedState()) {
  const fake = createFakePrisma(seed);
  const passwordService = {
    verify: jest.fn().mockResolvedValue(true),
    verifyDummy: jest.fn().mockResolvedValue(undefined),
    hash: jest.fn().mockResolvedValue('hashed-new'),
  };
  const tokenService = { hashToken: jest.fn((token: string) => `hash:${token}`) };
  const config = { get: jest.fn().mockReturnValue(undefined) };
  const loginThrottle = {
    acquire: jest.fn(),
    release: jest.fn(),
    recordFailure: jest.fn(),
    recordSuccess: jest.fn(),
  };
  const loginHistory = {
    record: jest.fn().mockResolvedValue(undefined),
    fromRequest: jest.fn().mockReturnValue({}),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const sessionService = new SessionService(
    fake.prisma as unknown as PrismaService,
    {} as TokenService,
  );
  const service = new AuthService(
    fake.prisma as unknown as PrismaService,
    config as never,
    passwordService as never,
    tokenService as never,
    sessionService,
    {} as never,
    loginHistory as never,
    loginThrottle as never,
    audit as never,
  );

  return { service, sessionService, fake, loginHistory, audit, passwordService, loginThrottle };
}

function authUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'u1',
    username: 'alice',
    role: UserRole.USER,
    sessionId: 's-current',
    ...overrides,
  };
}

function req(): Request {
  return { headers: {}, cookies: {}, ip: '127.0.0.1' } as unknown as Request;
}

describe('AuthService password mutation atomicity', () => {
  it('changes the password and revokes the other sessions in one transaction', async () => {
    const seed = seedState();
    seed.resetTokens = [
      {
        id: 't-pending',
        userId: 'u1',
        tokenHash: 'hash:pending-reset',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        createdById: 'u2',
      },
    ];
    const { service, sessionService, fake } = createAuthService(seed);
    const revokeSpy = jest.spyOn(sessionService, 'revokeAll');

    await service.changePassword(
      authUser(),
      {
        currentPassword: 'old-password',
        newPassword: 'new-password',
        confirmNewPassword: 'new-password',
      },
      req(),
    );

    const state = fake.getState();
    expect(state.users.find((user) => user.id === 'u1')!.passwordHash).toBe('hashed-new');
    expect(state.sessions.find((session) => session.id === 's-other')).toMatchObject({
      revokedReason: 'PASSWORD_CHANGED',
    });
    expect(state.sessions.find((session) => session.id === 's-other')!.revokedAt).not.toBeNull();
    expect(state.sessions.find((session) => session.id === 's-current')!.revokedAt).toBeNull();
    expect(state.sessions.find((session) => session.id === 's-bob')!.revokedAt).toBeNull();
    expect(state.resetTokens[0].usedAt).not.toBeNull();
    expect(revokeSpy).toHaveBeenCalledWith('u1', 'PASSWORD_CHANGED', 's-current', fake.getLastTx());
  });

  it('rolls the password update back when session revocation fails', async () => {
    const seed = seedState();
    seed.resetTokens = [
      {
        id: 't-pending',
        userId: 'u1',
        tokenHash: 'hash:pending-reset',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        createdById: 'u2',
      },
    ];
    const { service, fake } = createAuthService(seed);
    fake.setSessionRevokeError(new Error('revocation failed'));

    await expect(
      service.changePassword(
        authUser(),
        {
          currentPassword: 'old-password',
          newPassword: 'new-password',
          confirmNewPassword: 'new-password',
        },
        req(),
      ),
    ).rejects.toThrow('revocation failed');

    const state = fake.getState();
    expect(state.users.find((user) => user.id === 'u1')!.passwordHash).toBe('alice-hash');
    expect(state.sessions.every((session) => session.revokedAt === null)).toBe(true);
    expect(state.resetTokens[0].usedAt).toBeNull();
  });

  it('returns a conflict and revokes nothing when the conditional update loses', async () => {
    const { service, fake } = createAuthService();
    fake.prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });

    let error: HttpException | undefined;
    try {
      await service.changePassword(
        authUser(),
        {
          currentPassword: 'old-password',
          newPassword: 'new-password',
          confirmNewPassword: 'new-password',
        },
        req(),
      );
    } catch (caught) {
      error = caught as HttpException;
    }

    expect(error?.getStatus()).toBe(409);
    expect(error?.getResponse()).toMatchObject({ code: 'PASSWORD_CHANGED_CONCURRENTLY' });
    expect(fake.prisma.session.updateMany).not.toHaveBeenCalled();
    expect(fake.getState().users.find((user) => user.id === 'u1')!.passwordHash).toBe('alice-hash');
  });

  it('rolls reset-token creation back when revocation fails during admin reset initiation', async () => {
    const seed = seedState();
    seed.resetTokens = [
      {
        id: 't-old',
        userId: 'u2',
        tokenHash: 'old-token-hash',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        createdById: null,
      },
    ];
    const { service, fake, audit } = createAuthService(seed);
    fake.setSessionRevokeError(new Error('revocation failed'));

    await expect(
      service.adminResetInitiate(authUser(), { userId: 'u2' }, req()),
    ).rejects.toThrow('revocation failed');

    const state = fake.getState();
    expect(state.resetTokens).toHaveLength(1);
    expect(state.resetTokens[0].usedAt).toBeNull();
    expect(state.sessions.every((session) => session.revokedAt === null)).toBe(true);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('revokes only the target user sessions on admin reset initiation', async () => {
    const { service, sessionService, fake } = createAuthService();
    const revokeSpy = jest.spyOn(sessionService, 'revokeAll');

    const result = await service.adminResetInitiate(authUser(), { userId: 'u2' }, req());

    const state = fake.getState();
    expect(state.resetTokens).toHaveLength(1);
    expect(state.resetTokens[0].tokenHash).toBe(`hash:${result.resetToken}`);
    expect(state.resetTokens[0].tokenHash).not.toBe(result.resetToken);
    expect(state.sessions.find((session) => session.id === 's-bob')!.revokedAt).not.toBeNull();
    expect(state.sessions.find((session) => session.id === 's-current')!.revokedAt).toBeNull();
    expect(revokeSpy).toHaveBeenCalledWith('u2', 'ADMIN_RESET', undefined, fake.getLastTx());
  });

  it('rolls password and reset-token changes back when revocation fails during reset completion', async () => {
    const seed = seedState();
    seed.resetTokens = [
      {
        id: 't1',
        userId: 'u2',
        tokenHash: 'hash:reset-token',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        createdById: 'u1',
      },
    ];
    const { service, fake } = createAuthService(seed);
    fake.setSessionRevokeError(new Error('revocation failed'));

    await expect(
      service.resetPassword(
        {
          token: 'reset-token',
          newPassword: 'new-password',
          confirmNewPassword: 'new-password',
        },
        req(),
      ),
    ).rejects.toThrow('revocation failed');

    const state = fake.getState();
    expect(state.users.find((user) => user.id === 'u2')!.passwordHash).toBe('bob-hash');
    expect(state.resetTokens[0].usedAt).toBeNull();
    expect(state.sessions.find((session) => session.id === 's-bob')!.revokedAt).toBeNull();
  });

  it('revokes the target user sessions on reset completion', async () => {
    const seed = seedState();
    seed.resetTokens = [
      {
        id: 't1',
        userId: 'u2',
        tokenHash: 'hash:reset-token',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        createdById: 'u1',
      },
    ];
    const { service, fake } = createAuthService(seed);

    await service.resetPassword(
      {
        token: 'reset-token',
        newPassword: 'new-password',
        confirmNewPassword: 'new-password',
      },
      req(),
    );

    const state = fake.getState();
    expect(state.users.find((user) => user.id === 'u2')!.passwordHash).toBe('hashed-new');
    expect(state.resetTokens[0].usedAt).not.toBeNull();
    expect(state.sessions.find((session) => session.id === 's-bob')).toMatchObject({
      revokedReason: 'ADMIN_RESET',
    });
    expect(state.sessions.find((session) => session.id === 's-current')!.revokedAt).toBeNull();
  });

  it.each<[string, Partial<FakeUser>]>([
    ['disabled', { accountStatus: AccountStatus.DISABLED }],
    ['deleted', { accountStatus: AccountStatus.DELETED, deletedAt: new Date() }],
    ['promoted to ADMIN', { role: UserRole.ADMIN }],
  ])('rejects reset completion when the target is %s', async (_label, overrides) => {
    const seed = seedState();
    seed.users = seedState().users!.map((user) =>
      user.id === 'u2' ? { ...user, ...overrides } : user,
    );
    seed.resetTokens = [
      {
        id: 't1',
        userId: 'u2',
        tokenHash: 'hash:reset-token',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        createdById: 'u1',
      },
    ];
    const { service, fake } = createAuthService(seed);

    let error: HttpException | undefined;
    try {
      await service.resetPassword(
        {
          token: 'reset-token',
          newPassword: 'new-password',
          confirmNewPassword: 'new-password',
        },
        req(),
      );
    } catch (caught) {
      error = caught as HttpException;
    }

    expect(error?.getStatus()).toBe(400);
    expect(error?.getResponse()).toMatchObject({ code: 'INVALID_RESET_TOKEN' });
    const state = fake.getState();
    expect(state.users.find((user) => user.id === 'u2')!.passwordHash).toBe('bob-hash');
    expect(state.resetTokens[0].usedAt).toBeNull();
  });
});

describe('AuthService login timing consistency', () => {
  async function captureLoginError(
    service: AuthService,
    username: string,
  ): Promise<HttpException> {
    try {
      await service.login({ username, password: 'wrong-password' }, req(), {} as never);
    } catch (caught) {
      return caught as HttpException;
    }
    throw new Error('login unexpectedly succeeded');
  }

  it('runs dummy verification for unknown accounts', async () => {
    const { service, passwordService } = createAuthService();

    const error = await captureLoginError(service, 'nobody');

    expect(error.getResponse()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(passwordService.verifyDummy).toHaveBeenCalledTimes(1);
    expect(passwordService.verify).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<FakeUser>]>([
    ['disabled', { accountStatus: AccountStatus.DISABLED }],
    ['deleted', { accountStatus: AccountStatus.DELETED, deletedAt: new Date() }],
  ])('runs dummy verification for %s accounts', async (_label, overrides) => {
    const seed = seedState();
    seed.users = seedState().users!.map((user) =>
      user.id === 'u2' ? { ...user, ...overrides } : user,
    );
    const { service, passwordService } = createAuthService(seed);

    const error = await captureLoginError(service, 'bob');

    expect(error.getResponse()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(passwordService.verifyDummy).toHaveBeenCalledTimes(1);
    expect(passwordService.verify).not.toHaveBeenCalled();
  });

  it('keeps the active-account path unchanged', async () => {
    const { service, passwordService } = createAuthService();
    passwordService.verify.mockResolvedValueOnce(false);

    const error = await captureLoginError(service, 'alice');

    expect(error.getResponse()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(passwordService.verify).toHaveBeenCalledTimes(1);
    expect(passwordService.verifyDummy).not.toHaveBeenCalled();
  });
});
