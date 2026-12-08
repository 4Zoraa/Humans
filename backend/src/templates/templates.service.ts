import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ResourcePolicyService } from '../access-control/resource-policy.service';
import { AuthUser } from '../auth/interfaces';
import { paginationParams, PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ResourcePolicyService,
  ) {}

  async list(user: AuthUser, query: PaginationQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.DocumentTemplateWhereInput = {
      OR: [{ ownerId: user.id }, { isSystemTemplate: true }],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.documentTemplate.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          ownerId: true,
          name: true,
          description: true,
          isSystemTemplate: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.documentTemplate.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  get(user: AuthUser, templateId: string) {
    return this.policy.getReadableTemplate(user, templateId);
  }
}
