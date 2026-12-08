import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ResourcePolicyService } from '../access-control/resource-policy.service';
import { AuthUser } from '../auth/interfaces';
import { paginationParams, PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ResourcePolicyService,
  ) {}

  async list(user: AuthUser, query: PaginationQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.NotificationWhereInput = { recipientId: user.id };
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

  get(user: AuthUser, notificationId: string) {
    return this.policy.getOwnedNotification(user, notificationId);
  }
}
