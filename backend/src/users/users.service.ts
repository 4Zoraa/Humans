import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccountStatus,
  DocumentStatus,
  Prisma,
  User,
  UserRole,
} from '@prisma/client';
import { AuthError } from '../common/auth-error';
import { ActivityQueryDto } from '../common/dto/activity-query.dto';
import { LoginHistoryQueryDto } from '../common/dto/login-history-query.dto';
import { paginationParams } from '../common/dto/pagination-query.dto';
import { AuthUser } from '../auth/interfaces';
import { SessionService } from '../auth/services';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminUsersQueryDto, UpdateAccountStatusDto, UserDirectoryQueryDto } from './dto';

type AccountMetadata = Pick<
  User,
  | 'id'
  | 'username'
  | 'role'
  | 'accountStatus'
  | 'createdAt'
  | 'updatedAt'
  | 'deletedAt'
>;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessionService: SessionService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private get accountRetentionDays(): number {
    return this.config.get<number>('retention.accountRetentionDays', 30);
  }

  private accountMetadata(user: AccountMetadata): AccountMetadata {
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      accountStatus: user.accountStatus,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      deletedAt: user.deletedAt,
    };
  }

  async me(user: AuthUser): Promise<AccountMetadata> {
    const dbUser = await this.prisma.user.findFirst({
      where: { id: user.id, deletedAt: null },
    });
    if (!dbUser) {
      throw AuthError.unauthorized('UNAUTHENTICATED', 'Authentication required');
    }
    return this.accountMetadata(dbUser);
  }

  async loginHistory(user: AuthUser, query: LoginHistoryQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.LoginHistoryWhereInput = {
      userId: user.id,
      ...(query.eventType ? { eventType: query.eventType } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.loginHistory.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          eventType: true,
          userAgent: true,
          ipAddress: true,
          createdAt: true,
        },
      }),
      this.prisma.loginHistory.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  async activity(user: AuthUser, query: ActivityQueryDto) {    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.ActivityLogWhereInput = {
      actorId: user.id,
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.activityLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          metadata: true,
          createdAt: true,
        },
      }),
      this.prisma.activityLog.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  /**
   * Search-only directory for recipient pickers: active, non-deleted accounts
   * other than the caller, exposing only id and username.
   */
  async directory(user: AuthUser, query: UserDirectoryQueryDto) {
    const search = query.search.trim();
    if (search.length < 2) return { items: [] };
    const items = await this.prisma.user.findMany({
      where: {
        id: { not: user.id },
        accountStatus: AccountStatus.ACTIVE,
        deletedAt: null,
        username: { contains: search },
      },
      select: { id: true, username: true },
      orderBy: { username: 'asc' },
      take: Math.min(query.limit ?? 10, 20),
    });
    return { items };
  }

  async adminList(query: AdminUsersQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.UserWhereInput = {
      ...(query.search ? { username: { contains: query.search } } : {}),
      ...(query.role ? { role: query.role } : {}),
      ...(query.accountStatus ? { accountStatus: query.accountStatus } : {}),
    };
    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          username: true,
          role: true,
          accountStatus: true,
          createdAt: true,
          updatedAt: true,
          deletedAt: true,
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items: users, page, limit, total };
  }

  async adminGet(targetId: string): Promise<AccountMetadata> {
    const target = await this.prisma.user.findUnique({ where: { id: targetId } });
    if (!target) {
      throw AuthError.notFound('User not found');
    }
    return this.accountMetadata(target);
  }

  async adminActivity(targetId: string, query: ActivityQueryDto) {
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true },
    });
    if (!target) {
      throw AuthError.notFound('User not found');
    }
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.ActivityLogWhereInput = {
      AND: [
        {
          OR: [
            { actorId: targetId },
            { entityType: 'User', entityId: targetId },
          ],
        },
        ...(query.action ? [{ action: query.action }] : []),
        ...(query.entityType ? [{ entityType: query.entityType }] : []),
      ],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.activityLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          actor: { select: { id: true, username: true, role: true } },
        },
      }),
      this.prisma.activityLog.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  async adminUpdateStatus(
    admin: AuthUser,
    targetId: string,
    dto: UpdateAccountStatusDto,
  ): Promise<AccountMetadata> {
    const updated = await this.prisma.$transaction(
      async (tx) => {
        const target = await tx.user.findUnique({ where: { id: targetId } });
        if (!target) {
          throw AuthError.notFound('User not found');
        }
        if (target.id === admin.id) {
          throw AuthError.conflict(
            'CANNOT_MODIFY_SELF',
            'Administrators cannot change their own account status',
          );
        }
        if (
          target.accountStatus === AccountStatus.DELETED ||
          target.deletedAt
        ) {
          throw AuthError.conflict(
            'ACCOUNT_ALREADY_DELETED',
            'Deleted accounts cannot be modified',
          );
        }
        if (
          dto.status === AccountStatus.DISABLED &&
          target.role === UserRole.ADMIN &&
          target.accountStatus === AccountStatus.ACTIVE
        ) {
          const otherAdmins = await tx.user.count({
            where: {
              id: { not: target.id },
              role: UserRole.ADMIN,
              accountStatus: AccountStatus.ACTIVE,
              deletedAt: null,
            },
          });
          if (otherAdmins === 0) {
            throw AuthError.conflict(
              'LAST_ADMIN_PROTECTED',
              'At least one active administrator must remain',
            );
          }
        }
        if (
          dto.status === AccountStatus.DISABLED &&
          target.role === UserRole.ADMIN
        ) {
          throw AuthError.forbidden(
            'FORBIDDEN',
            'Administrator accounts cannot be disabled by another administrator',
          );
        }
        return tx.user.update({
          where: { id: target.id },
          data: { accountStatus: dto.status },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    if (dto.status === AccountStatus.DISABLED) {
      await this.sessionService.revokeAll(updated.id, 'ACCOUNT_DISABLED');
    }
    await this.audit.record({
      actorId: admin.id,
      action:
        dto.status === AccountStatus.DISABLED
          ? 'ACCOUNT_DISABLED'
          : 'ACCOUNT_REACTIVATED',
      entityType: 'User',
      entityId: updated.id,
      metadata: { status: dto.status },
    });
    return this.accountMetadata(updated);
  }

  async adminDelete(admin: AuthUser, targetId: string) {
    let targetUsername = '';
    const retained = await this.prisma.$transaction(
      async (tx) => {
        const target = await tx.user.findUnique({ where: { id: targetId } });
        if (!target) {
          throw AuthError.notFound('User not found');
        }
        targetUsername = target.username;
        if (target.id === admin.id) {
          throw AuthError.conflict(
            'CANNOT_MODIFY_SELF',
            'Administrators cannot delete their own account',
          );
        }
        if (
          target.accountStatus === AccountStatus.DELETED ||
          target.deletedAt
        ) {
          throw AuthError.conflict(
            'ACCOUNT_ALREADY_DELETED',
            'Account is already deleted',
          );
        }
        if (
          target.role === UserRole.ADMIN &&
          target.accountStatus === AccountStatus.ACTIVE
        ) {
          const otherAdmins = await tx.user.count({
            where: {
              id: { not: target.id },
              role: UserRole.ADMIN,
              accountStatus: AccountStatus.ACTIVE,
              deletedAt: null,
            },
          });
          if (otherAdmins === 0) {
            throw AuthError.conflict(
              'LAST_ADMIN_PROTECTED',
              'At least one active administrator must remain',
            );
          }
        }
        if (target.role === UserRole.ADMIN) {
          throw AuthError.forbidden(
            'FORBIDDEN',
            'Administrator accounts cannot be deleted by another administrator',
          );
        }

        const now = new Date();
        const documents = await tx.document.findMany({
          where: { ownerId: target.id },
          select: { id: true },
        });
        const documentIds = documents.map((document) => document.id);

        await tx.user.update({
          where: { id: target.id },
          data: {
            accountStatus: AccountStatus.DELETED,
            deletedAt: now,
          },
        });

        const deletedDocuments = await tx.document.updateMany({
          where: { ownerId: target.id, deletedAt: null },
          data: {
            status: DocumentStatus.DELETED,
            deletedAt: now,
          },
        });

        const deletedFiles = await tx.documentFile.updateMany({
          where: {
            deletedAt: null,
            OR: [
              { ownerId: target.id },
              ...(documentIds.length > 0
                ? [{ documentId: { in: documentIds } }]
                : []),
            ],
          },
          data: { deletedAt: now },
        });

        await tx.disposition.updateMany({
          where: {
            revokedAt: null,
            OR: [
              { senderId: target.id },
              { recipientId: target.id },
              ...(documentIds.length > 0
                ? [{ documentId: { in: documentIds } }]
                : []),
            ],
          },
          data: { revokedAt: now },
        });

        return {
          documentsRetained: deletedDocuments.count,
          filesRetained: deletedFiles.count,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.sessionService.revokeAll(targetId, 'ACCOUNT_DELETED');
    await this.audit.record({
      actorId: admin.id,
      action: 'ACCOUNT_SOFT_DELETED',
      entityType: 'User',
      entityId: targetId,
      metadata: {
        username: targetUsername,
        retentionDays: this.accountRetentionDays,
        documentsRetained: retained.documentsRetained,
        filesRetained: retained.filesRetained,
      },
    });

    return {
      success: true,
      userId: targetId,
      accountStatus: AccountStatus.DELETED,
      retentionDays: this.accountRetentionDays,
      ...retained,
    };
  }
}
