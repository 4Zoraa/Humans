import { Injectable } from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { ResourcePolicyService } from '../access-control/resource-policy.service';
import { AuthUser } from '../auth/interfaces';
import { paginationParams } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { isNotificationEnabled } from '../settings/settings.util';
import { NotificationsQueryDto } from './dto';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ResourcePolicyService,
    private readonly settings: SettingsService,
  ) {}

  async list(user: AuthUser, query: NotificationsQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.NotificationWhereInput = {
      recipientId: user.id,
      ...(query.unread === undefined
        ? {}
        : query.unread
          ? { readAt: null }
          : { readAt: { not: null } }),
      ...(query.type ? { notificationType: query.type } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.notification.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  async get(user: AuthUser, notificationId: string) {
    return this.policy.getOwnedNotification(user, notificationId);
  }

  async markRead(user: AuthUser, notificationId: string) {
    const notification = await this.policy.getOwnedNotification(user, notificationId);
    if (notification.readAt) {
      return notification;
    }
    return this.prisma.notification.update({
      where: { id: notification.id },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(user: AuthUser) {
    const result = await this.prisma.notification.updateMany({
      where: { recipientId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  async notify(
    input: {
      recipientId: string;
      title: string;
      message: string;
      notificationType: NotificationType;
      relatedDocumentId?: string | null;
    },
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const preferences = await this.settings.getPreferences(input.recipientId);
    if (!isNotificationEnabled(input.notificationType, preferences)) {
      return null;
    }
    const exists = await tx.notification.findFirst({
      where: {
        recipientId: input.recipientId,
        notificationType: input.notificationType,
        relatedDocumentId: input.relatedDocumentId ?? null,
        readAt: null,
      },
      select: { id: true },
    });
    if (exists) return exists;
    return tx.notification.create({
      data: {
        recipientId: input.recipientId,
        title: input.title,
        message: input.message,
        notificationType: input.notificationType,
        relatedDocumentId: input.relatedDocumentId ?? null,
      },
    });
  }
}
