import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { GoogleDriveService } from '../storage/google-drive.service';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MIN_INTERVAL_MS = 60_000;
const MAX_PER_PASS = 1_000;

interface DocumentPurgeCounts {
  files: number;
  revisions: number;
  dispositions: number;
  notifications: number;
}

export interface DocumentPurgeSummary extends DocumentPurgeCounts {
  purged: number;
}

export interface AccountPurgeSummary extends DocumentPurgeCounts {
  purged: number;
  documents: number;
}

export interface RetentionRunSummary {
  startedAt: string;
  finishedAt: string;
  retentionDays: { documents: number; accounts: number };
  documents: DocumentPurgeSummary;
  accounts: AccountPurgeSummary;
}

@Injectable()
export class RetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RetentionService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private lastRun: RetentionRunSummary | null = null;
  private inFlight: Promise<RetentionRunSummary | null> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly drive: GoogleDriveService,
  ) {}

  onModuleInit(): void {
    if (!this.config.get<boolean>('retention.schedulerEnabled', true)) {
      this.logger.log('Retention scheduler is disabled');
      return;
    }
    const intervalMs = Math.max(
      this.config.get<number>('retention.intervalMs', 21_600_000),
      MIN_INTERVAL_MS,
    );
    this.timer = setInterval(() => {
      if (this.inFlight) return;
      this.inFlight = this.run()
        .catch((error) => {
          this.logger.error(
            `Scheduled retention purge failed: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
          return null;
        })
        .finally(() => {
          this.inFlight = null;
        });
    }, intervalMs);
    // Do not keep the Node process alive solely for the scheduler.
    (this.timer as { unref?: () => void }).unref?.();
    this.logger.log(
      `Retention scheduler started (every ${Math.round(intervalMs / 60_000)} min)`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    const inFlight = this.inFlight;
    if (!inFlight) return;

    // Bounded drain: never let shutdown hang on a long purge, and never leave
    // a timer that keeps the process alive.
    const timeoutMs = Math.max(
      0,
      this.config.get<number>('retention.shutdownTimeoutMs', 10_000),
    );
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const timedOut = await Promise.race<boolean>([
      inFlight.then(() => false),
      new Promise<boolean>((resolve) => {
        timeout = setTimeout(() => resolve(true), timeoutMs);
        (timeout as { unref?: () => void }).unref?.();
      }),
    ]);
    if (timeout) clearTimeout(timeout);

    if (timedOut) {
      this.logger.warn(
        `Retention purge did not finish within ${timeoutMs}ms during shutdown; continuing`,
      );
    } else {
      this.logger.log('Retention purge drained during shutdown');
    }
  }

  status() {
    return {
      schedulerEnabled: this.config.get<boolean>('retention.schedulerEnabled', true),
      intervalMs: this.config.get<number>('retention.intervalMs', 21_600_000),
      documentRetentionDays: this.documentRetentionDays,
      accountRetentionDays: this.accountRetentionDays,
      lastRun: this.lastRun,
    };
  }

  private get documentRetentionDays(): number {
    return this.config.get<number>('retention.documentRetentionDays', 30);
  }

  private get accountRetentionDays(): number {
    return this.config.get<number>('retention.accountRetentionDays', 30);
  }

  private cutoff(days: number): Date {
    return new Date(Date.now() - days * MS_PER_DAY);
  }

  /**
   * Permanently removes recycle-bin documents and soft-deleted accounts whose
   * retention window has elapsed. Safe to call concurrently: every delete is an
   * idempotent `deleteMany` scoped to already-expired rows.
   */
  async run(): Promise<RetentionRunSummary> {
    if (this.running) {
      // A pass is already underway; report the last completed summary.
      return (
        this.lastRun ?? {
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
          retentionDays: {
            documents: this.documentRetentionDays,
            accounts: this.accountRetentionDays,
          },
          documents: this.emptyDocumentSummary(),
          accounts: this.emptyAccountSummary(),
        }
      );
    }

    this.running = true;
    const startedAt = new Date();
    try {
      const documents = await this.purgeExpiredDocuments();
      const accounts = await this.purgeExpiredAccounts();
      const summary: RetentionRunSummary = {
        startedAt: startedAt.toISOString(),
        finishedAt: new Date().toISOString(),
        retentionDays: {
          documents: this.documentRetentionDays,
          accounts: this.accountRetentionDays,
        },
        documents,
        accounts,
      };
      this.lastRun = summary;

      if (documents.purged > 0 || accounts.purged > 0) {
        await this.audit.record({
          actorId: null,
          action: 'RETENTION_PURGE_RUN',
          entityType: 'Retention',
          entityId: null,
          metadata: {
            documentsPurged: documents.purged,
            accountsPurged: accounts.purged,
            documentRetentionDays: this.documentRetentionDays,
            accountRetentionDays: this.accountRetentionDays,
          },
        });
        this.logger.log(
          `Retention purge removed ${documents.purged} document(s) and ${accounts.purged} account(s)`,
        );
      }
      return summary;
    } finally {
      this.running = false;
    }
  }

  private emptyDocumentSummary(): DocumentPurgeSummary {
    return { purged: 0, files: 0, revisions: 0, dispositions: 0, notifications: 0 };
  }

  private emptyAccountSummary(): AccountPurgeSummary {
    return {
      purged: 0,
      documents: 0,
      files: 0,
      revisions: 0,
      dispositions: 0,
      notifications: 0,
    };
  }

  async purgeExpiredDocuments(): Promise<DocumentPurgeSummary> {
    const cutoff = this.cutoff(this.documentRetentionDays);
    const expired = await this.prisma.document.findMany({
      where: { deletedAt: { not: null, lte: cutoff } },
      select: { id: true },
      orderBy: { deletedAt: 'asc' },
      take: MAX_PER_PASS,
    });

    const summary = this.emptyDocumentSummary();
    for (const document of expired) {
      const counts = await this.purgeDocument(document.id);
      if (!counts) continue;
      summary.purged += 1;
      summary.files += counts.files;
      summary.revisions += counts.revisions;
      summary.dispositions += counts.dispositions;
      summary.notifications += counts.notifications;
    }
    return summary;
  }

  private async purgeDocument(
    documentId: string,
  ): Promise<DocumentPurgeCounts | null> {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { id: true, ownerId: true, deletedAt: true },
    });
    if (!document || !document.deletedAt) return null;

    const files = await this.prisma.documentFile.findMany({
      where: { documentId },
      select: { externalFileId: true },
    });

    const counts = await this.prisma.$transaction(async (tx) => {
      const notifications = await tx.notification.deleteMany({
        where: { relatedDocumentId: documentId },
      });
      const dispositions = await tx.disposition.deleteMany({
        where: { documentId },
      });
      const revisions = await tx.documentRevision.deleteMany({
        where: { documentId },
      });
      const documentFiles = await tx.documentFile.deleteMany({
        where: { documentId },
      });
      await tx.document.delete({ where: { id: documentId } });
      return {
        notifications: notifications.count,
        dispositions: dispositions.count,
        revisions: revisions.count,
        files: documentFiles.count,
      };
    });

    await this.trashDriveFiles(files.map((file) => file.externalFileId));

    await this.audit.record({
      actorId: null,
      action: 'DOCUMENT_PURGED',
      entityType: 'Document',
      entityId: documentId,
      metadata: {
        ownerId: document.ownerId,
        files: counts.files,
        revisions: counts.revisions,
        dispositions: counts.dispositions,
        notifications: counts.notifications,
      },
    });
    return counts;
  }

  async purgeExpiredAccounts(): Promise<AccountPurgeSummary> {
    const cutoff = this.cutoff(this.accountRetentionDays);
    const expired = await this.prisma.user.findMany({
      where: {
        accountStatus: AccountStatus.DELETED,
        deletedAt: { not: null, lte: cutoff },
      },
      select: { id: true },
      orderBy: { deletedAt: 'asc' },
      take: MAX_PER_PASS,
    });

    const summary = this.emptyAccountSummary();
    for (const user of expired) {
      const counts = await this.purgeAccount(user.id);
      if (!counts) continue;
      summary.purged += 1;
      summary.documents += counts.documents;
      summary.files += counts.files;
      summary.revisions += counts.revisions;
      summary.dispositions += counts.dispositions;
      summary.notifications += counts.notifications;
    }
    return summary;
  }

  private async purgeAccount(
    userId: string,
  ): Promise<(DocumentPurgeCounts & { documents: number }) | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, accountStatus: true, deletedAt: true },
    });
    if (
      !user ||
      user.accountStatus !== AccountStatus.DELETED ||
      !user.deletedAt
    ) {
      return null;
    }

    const documents = await this.prisma.document.findMany({
      where: { ownerId: userId },
      select: { id: true },
    });
    const documentIds = documents.map((document) => document.id);
    const documentScope =
      documentIds.length > 0 ? [{ documentId: { in: documentIds } }] : [];

    const files = await this.prisma.documentFile.findMany({
      where: {
        OR: [{ ownerId: userId }, ...documentScope],
      },
      select: { externalFileId: true },
    });

    const counts = await this.prisma.$transaction(async (tx) => {
      const notifications = await tx.notification.deleteMany({
        where: {
          OR: [{ recipientId: userId }, ...(documentIds.length > 0
            ? [{ relatedDocumentId: { in: documentIds } }]
            : [])],
        },
      });
      const dispositions = await tx.disposition.deleteMany({
        where: {
          OR: [
            { senderId: userId },
            { recipientId: userId },
            ...documentScope,
          ],
        },
      });
      const revisions = await tx.documentRevision.deleteMany({
        where: {
          OR: [{ editorId: userId }, ...documentScope],
        },
      });
      const documentFiles = await tx.documentFile.deleteMany({
        where: {
          OR: [{ ownerId: userId }, ...documentScope],
        },
      });
      const removedDocuments = await tx.document.deleteMany({
        where: { ownerId: userId },
      });
      await tx.organizationProfile.deleteMany({ where: { ownerId: userId } });
      await tx.documentTemplate.deleteMany({ where: { ownerId: userId } });
      await tx.importJob.deleteMany({ where: { ownerId: userId } });
      await tx.exportJob.deleteMany({ where: { ownerId: userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.googleDriveConnection.deleteMany({ where: { userId } });
      // activity_logs / login_histories use ON DELETE SET NULL and are retained.
      await tx.user.delete({ where: { id: userId } });
      return {
        notifications: notifications.count,
        dispositions: dispositions.count,
        revisions: revisions.count,
        files: documentFiles.count,
        documents: removedDocuments.count,
      };
    });

    await this.trashDriveFiles(files.map((file) => file.externalFileId));

    await this.audit.record({
      actorId: null,
      action: 'ACCOUNT_PURGED',
      entityType: 'User',
      entityId: userId,
      metadata: {
        username: user.username,
        documents: counts.documents,
        files: counts.files,
        revisions: counts.revisions,
        dispositions: counts.dispositions,
        notifications: counts.notifications,
        accountRetentionDays: this.accountRetentionDays,
      },
    });
    return counts;
  }

  private async trashDriveFiles(
    externalFileIds: Array<string | null>,
  ): Promise<void> {
    for (const externalFileId of externalFileIds) {
      if (!externalFileId) continue;
      try {
        await this.drive.trashDocumentFile(externalFileId);
      } catch (error) {
        // DB purge is authoritative; sync reconciles any orphaned Drive file.
        this.logger.warn(
          `Drive trash failed during purge for file ${externalFileId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }
}
