import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditRecord {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(record: AuditRecord): Promise<void> {
    const data: Prisma.ActivityLogUncheckedCreateInput = {
      actorId: record.actorId ?? null,
      action: record.action,
      entityType: record.entityType,
      entityId: record.entityId ?? null,
    };
    if (record.metadata !== undefined) {
      data.metadata = record.metadata;
    }
    await this.prisma.activityLog.create({ data });
  }
}
