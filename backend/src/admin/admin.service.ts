import { Injectable } from '@nestjs/common';
import { FileUploadStatus, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/interfaces';
import { AuthError } from '../common/auth-error';
import { ActivityQueryDto } from '../common/dto/activity-query.dto';
import { paginationParams } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateSettingDto } from './dto';

const RESERVED_SETTING_KEYS = new Set([
  'initial_admin_completed',
  'app.branding',
  'storage.thresholds',
  'storage.last_sync',
]);
const SETTING_KEY_PATTERN = /^[a-zA-Z0-9_.-]{1,128}$/;

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private validateSettingKey(key: string): void {
    if (!SETTING_KEY_PATTERN.test(key)) {
      throw AuthError.badRequest(
        'VALIDATION_ERROR',
        'Setting key may only contain letters, numbers, dot, underscore, and hyphen',
      );
    }
    if (RESERVED_SETTING_KEYS.has(key)) {
      throw AuthError.conflict(
        'RESERVED_SETTING',
        'This system setting is managed internally and cannot be changed',
      );
    }
  }

  async listActivity(query: ActivityQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.ActivityLogWhereInput = {
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.activityLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          actor: {
            select: { id: true, username: true, role: true },
          },
        },
      }),
      this.prisma.activityLog.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  async storageSummary() {
    const [
      activeDocuments,
      retainedDocuments,
      activeFiles,
      retainedFiles,
      pendingFiles,
      failedFiles,
      providers,
      uploadStatuses,
      totals,
    ] = await Promise.all([
      this.prisma.document.count({ where: { deletedAt: null } }),
      this.prisma.document.count({ where: { deletedAt: { not: null } } }),
      this.prisma.documentFile.count({ where: { deletedAt: null } }),
      this.prisma.documentFile.count({ where: { deletedAt: { not: null } } }),
      this.prisma.documentFile.count({
        where: { deletedAt: null, uploadStatus: FileUploadStatus.PENDING },
      }),
      this.prisma.documentFile.count({
        where: { deletedAt: null, uploadStatus: FileUploadStatus.FAILED },
      }),
      this.prisma.documentFile.groupBy({
        by: ['storageProvider'],
        where: { deletedAt: null },
        _count: { _all: true },
        orderBy: { storageProvider: 'asc' },
      }),
      this.prisma.documentFile.groupBy({
        by: ['uploadStatus'],
        where: { deletedAt: null },
        _count: { _all: true },
        orderBy: { uploadStatus: 'asc' },
      }),
      this.prisma.documentFile.aggregate({
        where: { deletedAt: null },
        _sum: { fileSize: true },
      }),
    ]);

    return {
      documents: {
        active: activeDocuments,
        retainedDeleted: retainedDocuments,
      },
      files: {
        active: activeFiles,
        retainedDeleted: retainedFiles,
        pendingUploads: pendingFiles,
        failedUploads: failedFiles,
        totalBytes: (totals._sum.fileSize ?? BigInt(0)).toString(),
        byProvider: providers.map((provider) => ({
          storageProvider: provider.storageProvider,
          count: provider._count._all,
        })),
        byUploadStatus: uploadStatuses.map((status) => ({
          uploadStatus: status.uploadStatus,
          count: status._count._all,
        })),
      },
    };
  }

  listSettings() {
    return this.prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
  }

  async upsertSetting(admin: AuthUser, key: string, dto: UpdateSettingDto) {
    this.validateSettingKey(key);
    const value = dto.value as Prisma.InputJsonValue;
    const setting = await this.prisma.systemSetting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
    await this.audit.record({
      actorId: admin.id,
      action: 'SETTING_UPDATED',
      entityType: 'SystemSetting',
      entityId: null,
      metadata: { key },
    });
    return setting;
  }

  async deleteSetting(admin: AuthUser, key: string) {
    this.validateSettingKey(key);
    const deleted = await this.prisma.systemSetting.deleteMany({ where: { key } });
    if (deleted.count === 0) {
      throw AuthError.notFound('Setting not found');
    }
    await this.audit.record({
      actorId: admin.id,
      action: 'SETTING_DELETED',
      entityType: 'SystemSetting',
      entityId: null,
      metadata: { key },
    });
    return { success: true, key };
  }
}
