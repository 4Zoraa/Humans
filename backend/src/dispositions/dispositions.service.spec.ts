import { DispositionStatus, DispositionType } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/interfaces';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { DispositionsService } from './dispositions.service';

const alice = { id: 'alice', username: 'alice' } as unknown as AuthUser;
const bob = { id: 'bob', username: 'bob' } as unknown as AuthUser;
const carol = { id: 'carol', username: 'carol' } as unknown as AuthUser;

interface DispositionRecord {
  id: string;
  documentId: string;
  senderId: string;
  recipientId: string | null;
  instruction: string;
  dispositionType: DispositionType;
  status: DispositionStatus;
  expiresAt: Date | null;
  revokedAt: Date | null;
}

function seedDisposition(overrides: Partial<DispositionRecord> = {}): DispositionRecord {
  return {
    id: 'disp-1',
    documentId: 'doc-1',
    senderId: alice.id,
    recipientId: bob.id,
    instruction: '',
    dispositionType: DispositionType.FORWARD,
    status: DispositionStatus.PENDING,
    expiresAt: null,
    revokedAt: null,
    ...overrides,
  };
}

function buildHarness(seed?: DispositionRecord) {
  const document = { id: 'doc-1', ownerId: alice.id, title: 'Quarterly report', deletedAt: null };
  const knownUsers = new Set([alice.id, bob.id, carol.id]);
  const store = {
    dispositions: seed ? [structuredClone(seed)] : ([] as DispositionRecord[]),
    audits: [] as unknown[],
    notifications: [] as unknown[],
  };

  const tx = {
    user: {
      findMany: jest.fn(async ({ where }) =>
        (where.id.in as string[])
          .filter((id) => knownUsers.has(id))
          .map((id) => ({ id })),
      ),
      findUnique: jest.fn(async ({ where }) =>
        knownUsers.has(where.id) ? { id: where.id } : null,
      ),
    },
    disposition: {
      create: jest.fn(async ({ data }) => {
        const record: DispositionRecord = {
          id: `disp-${store.dispositions.length + 1}`,
          expiresAt: null,
          revokedAt: null,
          ...(data as DispositionRecord),
        };
        store.dispositions.push(record);
        return record;
      }),
      update: jest.fn(async ({ where, data }) => {
        const record = store.dispositions.find((entry) => entry.id === where.id);
        if (!record) throw new Error('disposition not found');
        Object.assign(record, data);
        return record;
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        const matches = store.dispositions.filter((record) => {
          if (record.id !== where.id) return false;
          if (where.status !== undefined && record.status !== where.status) return false;
          if (where.revokedAt !== undefined && record.revokedAt !== where.revokedAt) {
            return false;
          }
          return true;
        });
        matches.forEach((record) => Object.assign(record, data));
        return { count: matches.length };
      }),
      findUniqueOrThrow: jest.fn(async ({ where }) => {
        const record = store.dispositions.find((entry) => entry.id === where.id);
        if (!record) throw new Error('disposition not found');
        return record;
      }),
    },
  };

  const prisma = {
    document: { findFirst: jest.fn().mockResolvedValue(document) },
    disposition: {
      findUnique: jest.fn(async ({ where }) => {
        const record = store.dispositions.find((entry) => entry.id === where.id);
        return record ? structuredClone(record) : null;
      }),
    },
    $transaction: jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => {
      const snapshot = structuredClone(store);
      try {
        return await fn(tx);
      } catch (error) {
        store.dispositions = snapshot.dispositions;
        store.audits = snapshot.audits;
        store.notifications = snapshot.notifications;
        throw error;
      }
    }),
  };

  const audit = {
    record: jest.fn(async (record: unknown) => {
      store.audits.push(record);
    }),
  };
  const notifications = {
    notify: jest.fn(async (input: unknown) => {
      store.notifications.push(input);
    }),
  };

  const service = new DispositionsService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
    notifications as unknown as NotificationsService,
  );

  return { service, prisma, tx, audit, notifications, store, document };
}

describe('DispositionsService integrity', () => {
  it('deduplicates recipients and excludes the sender', async () => {
    const { service, tx, audit, notifications, store, document } = buildHarness();

    const created = await service.create(alice, {
      documentId: document.id,
      dispositionType: DispositionType.FORWARD,
      recipientUserIds: [bob.id, bob.id, alice.id],
      instruction: 'Please review',
    });

    expect(created).toHaveLength(1);
    expect(tx.disposition.create).toHaveBeenCalledTimes(1);
    expect(tx.disposition.create.mock.calls[0][0].data.recipientId).toBe(bob.id);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'DISPOSITION_CREATED' }),
      tx,
    );
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({ recipientId: bob.id }),
      tx,
    );
    expect(store.dispositions).toHaveLength(1);
    expect(store.audits).toHaveLength(1);
    expect(store.notifications).toHaveLength(1);
  });

  it('writes nothing when any recipient is missing', async () => {
    const { service, tx, audit, notifications, store, document } = buildHarness();

    const error = await service
      .create(alice, {
        documentId: document.id,
        dispositionType: DispositionType.FORWARD,
        recipientUserIds: [bob.id, 'missing-user'],
      })
      .catch((err) => err);

    expect((error as { getStatus: () => number }).getStatus()).toBe(404);
    expect(tx.disposition.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
    expect(store.dispositions).toHaveLength(0);
    expect(store.audits).toHaveLength(0);
    expect(store.notifications).toHaveLength(0);
  });

  it('rolls back the create when notification writing fails', async () => {
    const { service, notifications, store, document } = buildHarness();
    notifications.notify.mockRejectedValueOnce(new Error('notify failed'));

    const error = await service
      .create(alice, {
        documentId: document.id,
        dispositionType: DispositionType.FORWARD,
        recipientUserIds: [bob.id],
      })
      .catch((err) => err);

    expect((error as Error).message).toBe('notify failed');
    expect(store.dispositions).toHaveLength(0);
    expect(store.audits).toHaveLength(0);
    expect(store.notifications).toHaveLength(0);
  });

  it('rolls back a status update when audit writing fails', async () => {
    const { service, audit, store } = buildHarness(seedDisposition());
    audit.record.mockRejectedValueOnce(new Error('audit failed'));

    const error = await service
      .update(bob, 'disp-1', { status: DispositionStatus.IN_PROGRESS })
      .catch((err) => err);

    expect((error as Error).message).toBe('audit failed');
    expect(store.dispositions[0].status).toBe(DispositionStatus.PENDING);
    expect(store.audits).toHaveLength(0);
  });

  it('enforces sender/recipient authorization for status updates', async () => {
    const { service } = buildHarness(seedDisposition());

    const senderError = await service
      .update(alice, 'disp-1', { status: DispositionStatus.IN_PROGRESS })
      .catch((err) => err);
    expect((senderError as { getStatus: () => number }).getStatus()).toBe(403);

    const outsiderError = await service
      .update(carol, 'disp-1', { status: DispositionStatus.IN_PROGRESS })
      .catch((err) => err);
    expect((outsiderError as { getStatus: () => number }).getStatus()).toBe(404);
  });

  it('rolls back a revoke when notification writing fails', async () => {
    const { service, notifications, store } = buildHarness(seedDisposition());
    notifications.notify.mockRejectedValueOnce(new Error('notify failed'));

    const error = await service.revoke(alice, 'disp-1').catch((err) => err);

    expect((error as Error).message).toBe('notify failed');
    expect(store.dispositions[0].revokedAt).toBeNull();
    expect(store.audits).toHaveLength(0);
    expect(store.notifications).toHaveLength(0);
  });

  it('only the sender may revoke a disposition', async () => {
    const { service } = buildHarness(seedDisposition());

    const recipientError = await service.revoke(bob, 'disp-1').catch((err) => err);
    expect((recipientError as { getStatus: () => number }).getStatus()).toBe(404);

    const outsiderError = await service.revoke(carol, 'disp-1').catch((err) => err);
    expect((outsiderError as { getStatus: () => number }).getStatus()).toBe(404);
  });

  it('does not duplicate side effects when a concurrent revoke already won', async () => {
    const { service, prisma, audit, notifications, store } = buildHarness(seedDisposition());
    const committed = new Date('2026-01-01T00:00:00.000Z');
    prisma.disposition.findUnique.mockResolvedValueOnce(seedDisposition());
    store.dispositions[0].revokedAt = committed;

    const result = await service.revoke(alice, 'disp-1');

    expect(result.success).toBe(true);
    expect(result.revokedAt).toEqual(committed);
    expect(audit.record).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
  });
});
