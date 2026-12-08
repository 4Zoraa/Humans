import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ResourcePolicyService } from '../access-control/resource-policy.service';
import { AuthUser } from '../auth/interfaces';
import { paginationParams, PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ResourcePolicyService,
  ) {}

  async listImportJobs(user: AuthUser, query: PaginationQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.ImportJobWhereInput = { ownerId: user.id };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.importJob.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.importJob.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  getImportJob(user: AuthUser, jobId: string) {
    return this.policy.getOwnedImportJob(user, jobId);
  }

  async listExportJobs(user: AuthUser, query: PaginationQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.ExportJobWhereInput = { ownerId: user.id };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.exportJob.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.exportJob.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  getExportJob(user: AuthUser, jobId: string) {
    return this.policy.getOwnedExportJob(user, jobId);
  }
}
