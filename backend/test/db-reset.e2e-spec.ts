import { PrismaClient } from '@prisma/client';
import { resetDatabase } from './db-reset';
import { assertTestDatabaseUrl } from './test-db-guard';

function urlWithConnectionLimit(url: string, limit: number): string {
  const parsed = new URL(url);
  parsed.searchParams.set('connection_limit', String(limit));
  return parsed.toString();
}

describe('E2E database reset helper', () => {
  let prisma: PrismaClient;
  // One-connection pool: after a reset, the FOREIGN_KEY_CHECKS check provably
  // runs on the same MySQL connection the reset used.
  let singleConnection: PrismaClient;
  const databaseUrl = process.env.DATABASE_URL as string;

  beforeAll(() => {
    prisma = new PrismaClient();
    singleConnection = new PrismaClient({
      datasources: { db: { url: urlWithConnectionLimit(databaseUrl, 1) } },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await singleConnection.$disconnect();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  it('accepts test database URLs and rejects everything else', () => {
    expect(() => assertTestDatabaseUrl('mysql://u:p@h:3306/humans_test')).not.toThrow();
    expect(() => assertTestDatabaseUrl('mysql://u:p@h:3306/humans_db')).toThrow(/Refusing/);
    expect(() => assertTestDatabaseUrl('not-a-url')).toThrow(/Refusing/);
  });

  it('refuses to run against a non-test database', async () => {
    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'mysql://root:root@127.0.0.1:3306/humans_db';
    try {
      await expect(resetDatabase(prisma)).rejects.toThrow(/Refusing to run e2e tests/);
    } finally {
      process.env.DATABASE_URL = previous;
    }
  });

  it('removes rows from every application table, including a sentinel row', async () => {
    await prisma.user.create({
      data: { username: `sentinel_${Date.now()}`, passwordHash: 'not-a-real-hash' },
    });

    await resetDatabase(prisma);

    const tables = await prisma.$queryRawUnsafe<Array<{ TABLE_NAME: string }>>(
      "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'",
    );
    expect(tables.length).toBeGreaterThan(0);
    for (const { TABLE_NAME } of tables) {
      if (TABLE_NAME === '_prisma_migrations') continue;
      const rows = await prisma.$queryRawUnsafe<Array<{ c: bigint }>>(
        `SELECT COUNT(*) AS c FROM \`${TABLE_NAME}\``,
      );
      expect({ table: TABLE_NAME, count: Number(rows[0].c) }).toEqual({
        table: TABLE_NAME,
        count: 0,
      });
    }
    expect(await prisma.user.count()).toBe(0);
  });

  it('preserves Prisma migration metadata', async () => {
    const count = () =>
      prisma
        .$queryRawUnsafe<Array<{ c: bigint }>>('SELECT COUNT(*) AS c FROM `_prisma_migrations`')
        .then((rows) => Number(rows[0].c));

    const before = await count();
    await resetDatabase(prisma);
    const after = await count();

    expect(before).toBeGreaterThan(0);
    expect(after).toBe(before);
  });

  it('handles foreign-key relationships', async () => {
    const user = await prisma.user.create({
      data: { username: `fk_sentinel_${Date.now()}`, passwordHash: 'not-a-real-hash' },
    });
    const document = await prisma.document.create({
      data: { ownerId: user.id, documentType: 'INCOMING_LETTER', title: 'sentinel' },
    });
    await prisma.documentFile.create({
      data: {
        documentId: document.id,
        ownerId: user.id,
        originalFilename: 'sentinel.pdf',
        mimeType: 'application/pdf',
        fileSize: 1n,
      },
    });
    await prisma.disposition.create({
      data: {
        documentId: document.id,
        senderId: user.id,
        recipientId: user.id,
        instruction: 'sentinel',
        dispositionType: 'NOTE',
      },
    });
    await prisma.notification.create({
      data: {
        recipientId: user.id,
        title: 'sentinel',
        message: 'sentinel',
        notificationType: 'SYSTEM_NOTICE',
        relatedDocumentId: document.id,
      },
    });

    await expect(resetDatabase(prisma)).resolves.toBeUndefined();

    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.document.count()).toBe(0);
    expect(await prisma.documentFile.count()).toBe(0);
    expect(await prisma.disposition.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('restores FOREIGN_KEY_CHECKS after a successful reset', async () => {
    await resetDatabase(singleConnection);

    const rows = await singleConnection.$queryRawUnsafe<Array<{ fk: bigint | number }>>(
      'SELECT @@FOREIGN_KEY_CHECKS AS fk',
    );
    expect(Number(rows[0].fk)).toBe(1);
  });

  it('restores FOREIGN_KEY_CHECKS and propagates the error after a failed reset', async () => {
    const statements: string[] = [];
    let deletes = 0;
    const tx = {
      $executeRawUnsafe: async (sql: string) => {
        statements.push(sql);
        if (sql.startsWith('DELETE FROM')) {
          deletes += 1;
          if (deletes === 2) throw new Error('simulated delete failure');
        }
        return 0;
      },
      $queryRawUnsafe: async (sql: string) => {
        statements.push(sql);
        if (sql.includes('information_schema')) {
          return [{ TABLE_NAME: 'alpha' }, { TABLE_NAME: 'beta' }, { TABLE_NAME: '_prisma_migrations' }];
        }
        if (sql.includes('@@FOREIGN_KEY_CHECKS')) {
          return [{ fk: 1n }];
        }
        return [];
      },
    };
    const fakePrisma = {
      $transaction: async (callback: (client: typeof tx) => Promise<void>) => callback(tx),
    } as unknown as PrismaClient;

    await expect(resetDatabase(fakePrisma)).rejects.toThrow('simulated delete failure');

    const failedDelete = statements.indexOf('DELETE FROM `beta`');
    const restore = statements.indexOf('SET FOREIGN_KEY_CHECKS = 1');
    expect(failedDelete).toBeGreaterThan(-1);
    expect(restore).toBeGreaterThan(failedDelete);
    expect(statements).not.toContain('DELETE FROM `_prisma_migrations`');
  });
});
