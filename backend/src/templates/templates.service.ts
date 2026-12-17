import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { ResourcePolicyService } from '../access-control/resource-policy.service';
import { AuthError } from '../common/auth-error';
import { AuthUser } from '../auth/interfaces';
import { paginationParams } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTemplateDto, TemplatesQueryDto, UpdateTemplateDto } from './dto';

@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ResourcePolicyService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser, query: TemplatesQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.DocumentTemplateWhereInput = {
      OR: [{ ownerId: user.id }, { isSystemTemplate: true }],
    };
    if (query.documentType) {
      where.documentType = query.documentType;
    }
    const search = query.search?.trim();
    if (search) {
      where.name = { contains: search };
    }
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
          documentType: true,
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

  async create(user: AuthUser, dto: CreateTemplateDto) {
    const template = await this.prisma.documentTemplate.create({
      data: {
        ownerId: user.id,
        name: dto.name,
        description: dto.description ?? null,
        content: dto.content,
        documentType: dto.documentType ?? null,
        isSystemTemplate: false,
      },
    });
    await this.audit.record({
      actorId: user.id,
      action: 'TEMPLATE_CREATED',
      entityType: 'DocumentTemplate',
      entityId: template.id,
      metadata: { isSystemTemplate: false },
    });
    return template;
  }

  async update(user: AuthUser, templateId: string, dto: UpdateTemplateDto) {
    const template = await this.getOwnedTemplate(user, templateId);
    const data: Prisma.DocumentTemplateUncheckedUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.content !== undefined) data.content = dto.content;
    if (dto.documentType !== undefined) data.documentType = dto.documentType;

    const updated = await this.prisma.documentTemplate.update({
      where: { id: template.id },
      data,
    });
    await this.audit.record({
      actorId: user.id,
      action: 'TEMPLATE_UPDATED',
      entityType: 'DocumentTemplate',
      entityId: template.id,
      metadata: { isSystemTemplate: template.isSystemTemplate },
    });
    return updated;
  }

  async delete(user: AuthUser, templateId: string) {
    const template = await this.getOwnedTemplate(user, templateId);
    await this.prisma.documentTemplate.delete({ where: { id: template.id } });
    await this.audit.record({
      actorId: user.id,
      action: 'TEMPLATE_DELETED',
      entityType: 'DocumentTemplate',
      entityId: template.id,
      metadata: { isSystemTemplate: template.isSystemTemplate },
    });
    return { success: true, id: template.id };
  }

  private getOwnedTemplate(user: AuthUser, templateId: string) {
    return this.prisma.documentTemplate
      .findFirst({
        where: {
          id: templateId,
          ownerId: user.id,
          isSystemTemplate: false,
        },
      })
      .then((template) => {
        if (!template) {
          throw AuthError.notFound('Template not found');
        }
        return template;
      });
  }
}
