import { Prisma, PrismaClient } from '@prisma/client';
import { assertTestDatabaseUrl } from './test-db-guard';

// Tables that must survive a reset: Prisma's migration history is part of the
// database contract, not test data.
const PROTECTED_TABLES = new Set(['_prisma_migrations']);

// Table names come from information_schema, never from user input, but a strict
// allowlist keeps identifier interpolation provably safe.
const TABLE_NAME_PATTERN = /^[A-Za-z0-9_$]+$/;

// Interactive transactions default to a 5s timeout; a full reset on a busy
// test database can take longer.
const RESET_TIMEOUT_MS = 30_000;

interface TableNameRow {
  TABLE_NAME: string;
}

interface ForeignKeyCheckRow {
  fk: bigint | number;
}

function quoteIdentifier(name: string): string {
  if (!TABLE_NAME_PATTERN.test(name)) {
    throw new Error(`Refusing to reset table with unexpected name: "${name}"`);
  }
  return `\`${name}\``;
}

/**
 * Wipes every application table in the current database while preserving
 * Prisma migration metadata.
 *
 * Connection safety: `SET FOREIGN_KEY_CHECKS` is a session variable, so it is
 * only meaningful on one connection. The whole reset therefore runs inside a
 * single Prisma interactive transaction, which pins one pooled connection:
 * checks are disabled on that connection, the deletes run on it, and the value
 * is restored in a `finally` block and verified before the transaction ends.
 * Deletes are DML (not TRUNCATE, which is DDL and would implicitly commit), so
 * a failure rolls the whole reset back rather than leaving a partial wipe.
 */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set; refusing to reset the database');
  }
  assertTestDatabaseUrl(databaseUrl);

  await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
      let failure: unknown;
      try {
        const tables = await tx.$queryRawUnsafe<TableNameRow[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'",
        );
        if (tables.length === 0) {
          throw new Error('Database reset found no application tables; refusing to continue');
        }
        for (const { TABLE_NAME } of tables) {
          if (PROTECTED_TABLES.has(TABLE_NAME)) continue;
          await tx.$executeRawUnsafe(`DELETE FROM ${quoteIdentifier(TABLE_NAME)}`);
        }
      } catch (error) {
        failure = error;
      } finally {
        await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
      }

      const [check] = await tx.$queryRawUnsafe<ForeignKeyCheckRow[]>(
        'SELECT @@FOREIGN_KEY_CHECKS AS fk',
      );
      if (Number(check?.fk) !== 1) {
        throw new Error('FOREIGN_KEY_CHECKS could not be restored on the reset connection');
      }

      if (failure) throw failure;
    },
    { timeout: RESET_TIMEOUT_MS, maxWait: RESET_TIMEOUT_MS },
  );
}
