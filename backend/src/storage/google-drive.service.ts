import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileUploadStatus, GoogleDriveConnection } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/interfaces';
import { AuthError, AuthErrorCode } from '../common/auth-error';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { StorageThresholds } from '../settings/settings.constants';
import { computeStorageUsage, StorageUsageSummary } from './storage-monitoring.util';
import {
  DriveApiError,
  DriveFileRef,
  DriveQuota,
  DriveUploadResult,
  GoogleDriveApi,
} from './google-drive.client';
import { decryptToken, encryptToken } from './token-crypto.util';

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const ACCESS_TOKEN_SKEW_MS = 60 * 1000;
const STALE_PENDING_MS = 5 * 60 * 1000;

export interface DriveStatus {
  configured: boolean;
  connected: boolean;
  connectedEmail: string | null;
  folderId: string | null;
  connectedAt: Date | null;
}

export interface DriveQuotaReport {
  drive: {
    limit: string | null;
    usage: string | null;
    usageInDrive: string | null;
    usageInDriveTrash: string | null;
  };
  files: {
    count: number;
    totalBytes: string;
    byStatus: Record<string, number>;
  };
  checkedAt: Date;
}

export interface DriveMonitoringReport extends DriveStatus {
  thresholds: StorageThresholds;
  lastSync: {
    syncedAt: Date;
    compared: number;
    updated: number;
    missingInDrive: number;
    orphanedInDrive: number;
    stalePending: number;
  } | null;
  usage: StorageUsageSummary | null;
  files: DriveQuotaReport['files'] | null;
  checkedAt: Date;
}

export interface DriveSyncResult {
  compared: number;
  updated: number;
  missingInDrive: number;
  orphanedInDrive: number;
  stalePending: number;
  syncedAt: Date;
}

export type CallbackResult =
  | { status: 'connected' }
  | { status: 'error'; reason: 'state' | 'denied' | 'exchange' | 'folder' | 'refresh' };

@Injectable()
export class GoogleDriveService {
  private readonly logger = new Logger(GoogleDriveService.name);
  private refreshInFlight: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly client: GoogleDriveApi,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  private get encryptionKey(): string | undefined {
    return this.config.get<string>('security.tokenEncryptionKey');
  }

  // ---------------------------------------------------------------------------
  // Connection lifecycle
  // ---------------------------------------------------------------------------

  async getStatus(): Promise<DriveStatus> {
    const connection = await this.prisma.googleDriveConnection.findFirst();
    const connected = Boolean(connection?.encryptedRefreshToken);
    return {
      configured: this.client.isConfigured() && Boolean(this.encryptionKey),
      connected,
      connectedEmail: connected ? connection?.connectedEmail ?? null : null,
      folderId: connected ? connection?.folderId ?? null : null,
      connectedAt: connected ? connection?.createdAt ?? null : null,
    };
  }

  /** ADMIN-only: starts the OAuth flow and returns the Google consent URL. */
  async beginConnect(admin: AuthUser): Promise<{ url: string }> {
    if (!this.client.isConfigured() || !this.encryptionKey) {
      throw AuthError.withStatus(
        HttpStatus.SERVICE_UNAVAILABLE,
        'DRIVE_NOT_CONFIGURED',
        'Google Drive integration is not configured',
      );
    }
    const state = randomBytes(32).toString('base64url');
    const oauthStateExpiresAt = new Date(Date.now() + OAUTH_STATE_TTL_MS);
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.googleDriveConnection.findFirst();
      if (existing) {
        await tx.googleDriveConnection.update({
          where: { id: existing.id },
          data: {
            userId: admin.id,
            oauthState: state,
            oauthStateExpiresAt,
            oauthStateUserId: admin.id,
          },
        });
      } else {
        await tx.googleDriveConnection.create({
          data: {
            userId: admin.id,
            oauthState: state,
            oauthStateExpiresAt,
            oauthStateUserId: admin.id,
          },
        });
      }
    });
    return { url: this.client.buildAuthUrl(state) };
  }

  /**
   * Public OAuth callback: validates the single-use state, exchanges the code,
   * encrypts the issued tokens, and stores the single shared connection row.
   */
  async handleCallback(params: {
    code?: string;
    state?: string;
    error?: string;
  }): Promise<CallbackResult> {
    const now = new Date();
    // Consume the single-use state atomically: the conditional update is the
    // authority, so two concurrent callbacks can never both proceed.
    const consumed = params.state
      ? await this.prisma.googleDriveConnection.updateMany({
          where: {
            oauthState: params.state,
            oauthStateExpiresAt: { gt: now },
          },
          data: {
            oauthState: null,
            oauthStateExpiresAt: null,
            oauthStateUserId: null,
          },
        })
      : { count: 0 };

    if (consumed.count !== 1) {
      this.logger.warn('OAuth callback rejected: state mismatch or expired');
      return { status: 'error', reason: 'state' };
    }

    const connection = await this.prisma.googleDriveConnection.findFirst();
    if (!connection) {
      return { status: 'error', reason: 'state' };
    }

    if (params.error) {
      return { status: 'error', reason: 'denied' };
    }
    if (!params.code) {
      return { status: 'error', reason: 'exchange' };
    }

    let tokens;
    try {
      tokens = await this.client.exchangeCode(params.code);
    } catch (error) {
      this.logger.warn(`OAuth code exchange failed: ${(error as Error).message}`);
      return { status: 'error', reason: 'exchange' };
    }

    let connectedEmail: string | null = connection.connectedEmail;
    try {
      const info = await this.client.fetchUserInfo(tokens.accessToken);
      connectedEmail = info.email ?? connectedEmail;
    } catch (error) {
      this.logger.warn(`UserInfo fetch failed (non-fatal): ${(error as Error).message}`);
    }

    let folderId = connection.folderId;
    try {
      folderId = await this.client.ensureFolder(tokens.accessToken, folderId);
    } catch (error) {
      this.logger.warn(`Drive folder setup failed: ${(error as Error).message}`);
      return { status: 'error', reason: 'folder' };
    }

    const key = this.encryptionKey;
    const encryptedRefreshToken = tokens.refreshToken
      ? encryptToken(tokens.refreshToken, key)
      : connection.encryptedRefreshToken;
    if (!encryptedRefreshToken) {
      return { status: 'error', reason: 'refresh' };
    }

    const accessTokenExpiresAt = tokens.expiresIn
      ? new Date(Date.now() + tokens.expiresIn * 1000 - ACCESS_TOKEN_SKEW_MS)
      : new Date(Date.now() + 3_600_000 - ACCESS_TOKEN_SKEW_MS);

    await this.prisma.googleDriveConnection.update({
      where: { id: connection.id },
      data: {
        encryptedRefreshToken,
        encryptedAccessToken: encryptToken(tokens.accessToken, key),
        accessTokenExpiresAt,
        scopes: tokens.scope ?? null,
        connectedEmail,
        folderId,
      },
    });

    await this.audit.record({
      actorId: connection.userId,
      action: 'DRIVE_CONNECTED',
      entityType: 'GoogleDriveConnection',
      entityId: connection.id,
      metadata: { folderConfigured: Boolean(folderId) },
    });
    return { status: 'connected' };
  }

  /** ADMIN-only: drops the connection row. Drive files and DB rows are kept. */
  async disconnect(actor: AuthUser): Promise<{ success: true; connected: false }> {
    const existing = await this.prisma.googleDriveConnection.findFirst();
    if (!existing || !existing.encryptedRefreshToken) {
      throw AuthError.conflict('DRIVE_NOT_CONNECTED', 'Google Drive is not connected');
    }
    await this.prisma.googleDriveConnection.delete({ where: { id: existing.id } });
    await this.audit.record({
      actorId: actor.id,
      action: 'DRIVE_DISCONNECTED',
      entityType: 'GoogleDriveConnection',
      entityId: existing.id,
      metadata: {},
    });
    return { success: true, connected: false };
  }

  // ---------------------------------------------------------------------------
  // Token lifecycle
  // ---------------------------------------------------------------------------

  private async requireConnected(): Promise<GoogleDriveConnection> {
    const connection = await this.prisma.googleDriveConnection.findFirst();
    if (!connection || !connection.encryptedRefreshToken) {
      throw AuthError.conflict(
        'DRIVE_NOT_CONNECTED',
        'Google Drive is not connected',
      );
    }
    return connection;
  }

  /** Returns a valid access token, refreshing it first when close to expiry. */
  async getAccessToken(): Promise<string> {
    const connection = await this.requireConnected();
    const now = Date.now();
    if (
      connection.encryptedAccessToken &&
      connection.accessTokenExpiresAt &&
      connection.accessTokenExpiresAt.getTime() > now + ACCESS_TOKEN_SKEW_MS
    ) {
      return decryptToken(connection.encryptedAccessToken, this.encryptionKey);
    }
    return this.refreshAccessToken(connection);
  }

  private refreshAccessToken(connection: GoogleDriveConnection): Promise<string> {
    if (this.refreshInFlight) return this.refreshInFlight;

    const run = (async () => {
      if (!connection.encryptedRefreshToken) {
        throw AuthError.unauthorized(
          'DRIVE_TOKEN_REFRESH_FAILED',
          'Google Drive session expired. Reconnect the account.',
        );
      }
      const refreshToken = decryptToken(
        connection.encryptedRefreshToken,
        this.encryptionKey,
      );
      let accessToken: string;
      let newRefreshToken: string | undefined;
      let expiresIn: number | undefined;
      try {
        const tokens = await this.client.refreshAccessToken(refreshToken);
        accessToken = tokens.accessToken;
        newRefreshToken = tokens.refreshToken;
        expiresIn = tokens.expiresIn;
      } catch (error) {
        if (error instanceof HttpException) throw error;
        if (error instanceof DriveApiError) {
          if (error.status === 400 || error.status === 401) {
            throw AuthError.unauthorized(
              'DRIVE_TOKEN_REFRESH_FAILED',
              'Google Drive session expired. Reconnect the account.',
            );
          }
          if (error.reason === 'network_error') {
            throw AuthError.withStatus(
              HttpStatus.SERVICE_UNAVAILABLE,
              'DRIVE_API_ERROR',
              'Google Drive is unreachable',
            );
          }
        }
        this.logger.warn(`Token refresh failed: ${(error as Error).message}`);
        throw AuthError.withStatus(
          HttpStatus.BAD_GATEWAY,
          'DRIVE_API_ERROR',
          'Unable to refresh Google Drive access',
        );
      }

      const accessTokenExpiresAt = expiresIn
        ? new Date(Date.now() + expiresIn * 1000 - ACCESS_TOKEN_SKEW_MS)
        : new Date(Date.now() + 3_600_000 - ACCESS_TOKEN_SKEW_MS);
      await this.prisma.googleDriveConnection.update({
        where: { id: connection.id },
        data: {
          encryptedAccessToken: encryptToken(accessToken, this.encryptionKey),
          accessTokenExpiresAt,
          ...(newRefreshToken
            ? { encryptedRefreshToken: encryptToken(newRefreshToken, this.encryptionKey) }
            : {}),
        },
      });
      return accessToken;
    })();

    this.refreshInFlight = run;
    void run.catch(() => undefined).finally(() => {
      this.refreshInFlight = null;
    });
    return run;
  }

  /** Connection + folder context required by every file operation. */
  private async getStorageContext(): Promise<{ accessToken: string; folderId: string }> {
    const connection = await this.requireConnected();
    if (!connection.folderId) {
      throw AuthError.conflict('DRIVE_NOT_CONNECTED', 'Google Drive folder is not ready');
    }
    const accessToken = await this.getAccessToken();
    return { accessToken, folderId: connection.folderId };
  }

  /** Fast pre-flight check so uploads fail before any DB row is created. */
  async assertStorageReady(): Promise<void> {
    await this.getStorageContext();
  }

  // ---------------------------------------------------------------------------
  // Quota monitoring
  // ---------------------------------------------------------------------------

  async getQuota(): Promise<DriveQuotaReport> {
    const accessToken = await this.getAccessToken();
    let drive: DriveQuota;
    try {
      drive = await this.client.getQuota(accessToken);
    } catch (error) {
      throw this.mapDriveError(error, 'DRIVE_API_ERROR', HttpStatus.BAD_GATEWAY);
    }

    const [totals, grouped] = await Promise.all([
      this.prisma.documentFile.aggregate({
        where: { deletedAt: null },
        _count: { _all: true },
        _sum: { fileSize: true },
      }),
      this.prisma.documentFile.groupBy({
        by: ['uploadStatus'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
    ]);

    const byStatus: Record<string, number> = {};
    for (const group of grouped) {
      byStatus[group.uploadStatus] = group._count._all;
    }

    return {
      drive: {
        limit: drive.limit ?? null,
        usage: drive.usage ?? null,
        usageInDrive: drive.usageInDrive ?? null,
        usageInDriveTrash: drive.usageInDriveTrash ?? null,
      },
      files: {
        count: totals._count._all,
        totalBytes: (totals._sum.fileSize ?? BigInt(0)).toString(),
        byStatus,
      },
      checkedAt: new Date(),
    };
  }

  async getMonitoring(): Promise<DriveMonitoringReport> {
    const [status, thresholds, lastSync] = await Promise.all([
      this.getStatus(),
      this.settings.getStorageThresholds(),
      this.settings.getLastSync(),
    ]);
    if (!status.connected) {
      return {
        ...status,
        thresholds,
        lastSync,
        usage: null,
        files: null,
        checkedAt: new Date(),
      };
    }

    const quota = await this.getQuota();
    return {
      ...status,
      thresholds,
      lastSync,
      usage: computeStorageUsage(quota.drive, thresholds),
      files: quota.files,
      checkedAt: quota.checkedAt,
    };
  }

  // ---------------------------------------------------------------------------
  // Metadata synchronization (MySQL <-> Drive)
  // ---------------------------------------------------------------------------

  async sync(actor: AuthUser): Promise<DriveSyncResult> {
    const connection = await this.requireConnected();
    const { accessToken, folderId } = await this.getStorageContext();

    let driveFiles: DriveFileRef[];
    try {
      driveFiles = await this.client.listFolderFiles(accessToken, folderId);
    } catch (error) {
      throw this.mapDriveError(error, 'DRIVE_API_ERROR', HttpStatus.BAD_GATEWAY);
    }

    const driveById = new Map<string, DriveFileRef>(
      driveFiles.map((file) => [file.id, file]),
    );
    const dbRows = await this.prisma.documentFile.findMany({
      where: { deletedAt: null, externalFileId: { not: null } },
    });

    let updated = 0;
    let missingInDrive = 0;
    const missingIds: string[] = [];

    for (const row of dbRows) {
      const ref = row.externalFileId ? driveById.get(row.externalFileId) : undefined;
      if (!ref) {
        missingIds.push(row.id);
        missingInDrive += 1;
        continue;
      }
      const data: {
        fileSize?: bigint;
        originalFilename?: string;
        mimeType?: string;
      } = {};
      if (ref.size !== undefined && BigInt(ref.size) !== row.fileSize) {
        data.fileSize = BigInt(ref.size);
      }
      if (ref.name && ref.name !== row.originalFilename) {
        data.originalFilename = ref.name.slice(0, 255);
      }
      if (ref.mimeType && ref.mimeType !== row.mimeType) {
        data.mimeType = ref.mimeType.slice(0, 128);
      }
      if (Object.keys(data).length > 0) {
        await this.prisma.documentFile.update({
          where: { id: row.id },
          data,
        });
        updated += 1;
      }
    }

    if (missingIds.length > 0) {
      await this.prisma.documentFile.updateMany({
        where: { id: { in: missingIds } },
        data: { uploadStatus: FileUploadStatus.FAILED },
      });
    }

    // Rows stuck in PENDING (e.g. process crashed mid-upload) are marked failed.
    const stalePendingResult = await this.prisma.documentFile.updateMany({
      where: {
        uploadStatus: FileUploadStatus.PENDING,
        deletedAt: null,
        updatedAt: { lt: new Date(Date.now() - STALE_PENDING_MS) },
      },
      data: { uploadStatus: FileUploadStatus.FAILED },
    });

    const referencedIds = new Set(
      dbRows.map((row) => row.externalFileId).filter((id): id is string => Boolean(id)),
    );
    let orphanedInDrive = 0;
    for (const id of driveById.keys()) {
      if (!referencedIds.has(id)) orphanedInDrive += 1;
    }

    await this.audit.record({
      actorId: actor.id,
      action: 'DRIVE_SYNC_COMPLETED',
      entityType: 'GoogleDriveConnection',
      entityId: connection.id,
      metadata: {
        compared: dbRows.length,
        updated,
        missingInDrive,
        orphanedInDrive,
        stalePending: stalePendingResult.count,
      },
    });

    const syncedAt = new Date();
    await this.settings.recordLastSync({
      compared: dbRows.length,
      updated,
      missingInDrive,
      orphanedInDrive,
      stalePending: stalePendingResult.count,
    });

    return {
      compared: dbRows.length,
      updated,
      missingInDrive,
      orphanedInDrive,
      stalePending: stalePendingResult.count,
      syncedAt,
    };
  }

  // ---------------------------------------------------------------------------
  // File operations used by the documents module
  // ---------------------------------------------------------------------------

  async uploadDocumentFile(params: {
    documentId: string;
    ownerId: string;
    originalFilename: string;
    mimeType: string;
    content: Buffer;
  }): Promise<{ externalFileId: string; size: string }> {
    const { accessToken, folderId } = await this.getStorageContext();
    let result: DriveUploadResult;
    try {
      result = await this.client.uploadFile(accessToken, {
        name: params.originalFilename,
        mimeType: params.mimeType,
        parents: [folderId],
        appProperties: {
          documentId: params.documentId,
          ownerId: params.ownerId,
        },
        content: params.content,
      });
    } catch (error) {
      throw this.mapDriveError(error, 'DRIVE_UPLOAD_FAILED', HttpStatus.BAD_GATEWAY);
    }
    return { externalFileId: result.id, size: result.size };
  }

  async downloadDocumentFile(externalFileId: string): Promise<{
    content: Buffer;
    mimeType: string;
  }> {
    const { accessToken } = await this.getStorageContext();
    try {
      return await this.client.downloadFile(accessToken, externalFileId);
    } catch (error) {
      throw this.mapDriveError(error, 'DRIVE_DOWNLOAD_FAILED', HttpStatus.BAD_GATEWAY);
    }
  }

  /** Best-effort Drive-side trash; callers decide whether failure is fatal. */
  async trashDocumentFile(externalFileId: string): Promise<void> {
    const { accessToken } = await this.getStorageContext();
    try {
      await this.client.trashFile(accessToken, externalFileId);
    } catch (error) {
      throw this.mapDriveError(error, 'DRIVE_API_ERROR', HttpStatus.BAD_GATEWAY);
    }
  }

  // ---------------------------------------------------------------------------
  // Error normalization
  // ---------------------------------------------------------------------------

  private mapDriveError(
    error: unknown,
    fallbackCode: AuthErrorCode,
    fallbackStatus: HttpStatus,
  ): Error {
    if (error instanceof HttpException) {
      // Already mapped (e.g. DRIVE_NOT_CONNECTED from getStorageContext).
      return error;
    }
    if (error instanceof DriveApiError) {
      if (error.reason === 'storageQuotaExceeded' || error.reason === 'quotaExceeded') {
        return AuthError.withStatus(
          507 as HttpStatus,
          'DRIVE_QUOTA_EXCEEDED',
          'Google Drive storage quota exceeded',
        );
      }
      if (
        error.reason === 'rateLimitExceeded' ||
        error.reason === 'userRateLimitExceeded' ||
        error.status === 429
      ) {
        return AuthError.withStatus(
          HttpStatus.TOO_MANY_REQUESTS,
          'DRIVE_RATE_LIMITED',
          'Google rate limit reached. Please try again later.',
        );
      }
      if (error.reason === 'network_error') {
        return AuthError.withStatus(
          HttpStatus.SERVICE_UNAVAILABLE,
          'DRIVE_API_ERROR',
          'Google Drive is unreachable',
        );
      }
      if (error.status === 401) {
        return AuthError.unauthorized(
          'DRIVE_TOKEN_REFRESH_FAILED',
          'Google Drive session expired. Reconnect the account.',
        );
      }
      if (error.status === 404) {
        return AuthError.withStatus(
          HttpStatus.NOT_FOUND,
          'DRIVE_FILE_MISSING',
          'File no longer exists in Google Drive',
        );
      }
      this.logger.warn(
        `Drive error mapped to ${fallbackCode}: status=${error.status} reason=${error.reason}`,
      );
      return AuthError.withStatus(fallbackStatus, fallbackCode, error.message);
    }
    this.logger.error(
      `Unexpected Drive failure: ${error instanceof Error ? error.message : String(error)}`,
    );
    return AuthError.withStatus(
      fallbackStatus,
      fallbackCode,
      'Google Drive operation failed',
    );
  }
}
