import { Injectable } from '@nestjs/common';
import {
  DispositionStatus,
  DocumentStatus,
  DocumentType,
  UserRole,
} from '@prisma/client';
import { readableDocumentWhere } from '../access-control/resource-policy.service';
import { AdminService } from '../admin/admin.service';
import { AuthUser } from '../auth/interfaces';
import { PrismaService } from '../prisma/prisma.service';
import { buildDocumentReportWhere } from '../reports/report-filters';
import { DashboardQueryDto } from './dto/dashboard-query.dto';
import { buildTrendBuckets, resolveDashboardRange } from './dashboard.util';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly admin: AdminService,
  ) {}

  private async documentTypeSummary(
    baseWhere: ReturnType<typeof readableDocumentWhere>,
    documentType: DocumentType,
  ) {
    const where = { AND: [baseWhere, { documentType }] };
    const [total, ...statusCounts] = await Promise.all([
      this.prisma.document.count({ where }),
      ...Object.values(DocumentStatus).map((status) =>
        this.prisma.document.count({ where: { AND: [where, { status }] } }),
      ),
    ]);
    return {
      total,
      byStatus: Object.fromEntries(
        Object.values(DocumentStatus).map((status, index) => [
          status,
          statusCounts[index],
        ]),
      ) as Record<DocumentStatus, number>,
    };
  }

  private async dispositionSummary(
    field: 'senderId' | 'recipientId',
    userId: string,
  ) {
    const base = { [field]: userId, revokedAt: null };
    const [statusCounts, revoked] = await Promise.all([
      Promise.all(
        Object.values(DispositionStatus).map((status) =>
          this.prisma.disposition.count({ where: { ...base, status } }),
        ),
      ),
      this.prisma.disposition.count({
        where: { [field]: userId, revokedAt: { not: null } },
      }),
    ]);
    return {
      total: statusCounts.reduce((sum, value) => sum + value, 0),
      byStatus: Object.fromEntries(
        Object.values(DispositionStatus).map((status, index) => [
          status,
          statusCounts[index],
        ]),
      ) as Record<DispositionStatus, number>,
      revoked,
    };
  }

  async summary(user: AuthUser, query: DashboardQueryDto) {
    const now = new Date();
    const readable = readableDocumentWhere(user.id, now);
    const range = resolveDashboardRange({
      from: query.from,
      to: query.to,
      granularity:
        query.granularity && query.granularity !== 'auto'
          ? query.granularity
          : undefined,
    });
    const rangeWhere = buildDocumentReportWhere(
      user.id,
      { from: range.from.toISOString(), to: range.to.toISOString() },
      now,
    );

    const [
      totalDocuments,
      typeCounts,
      statusCounts,
      incoming,
      outgoing,
      received,
      sent,
      pendingReceived,
      recentDocuments,
      recentActivity,
      trendDocuments,
    ] = await Promise.all([
      this.prisma.document.count({ where: readable }),
      Promise.all(
        Object.values(DocumentType).map((documentType) =>
          this.prisma.document.count({
            where: { AND: [readable, { documentType }] },
          }),
        ),
      ),
      Promise.all(
        Object.values(DocumentStatus).map((status) =>
          this.prisma.document.count({
            where: { AND: [readable, { status }] },
          }),
        ),
      ),
      this.documentTypeSummary(readable, DocumentType.INCOMING_LETTER),
      this.documentTypeSummary(readable, DocumentType.OUTGOING_LETTER),
      this.dispositionSummary('recipientId', user.id),
      this.dispositionSummary('senderId', user.id),
      this.prisma.disposition.findMany({
        where: {
          recipientId: user.id,
          status: DispositionStatus.PENDING,
          revokedAt: null,
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          documentId: true,
          instruction: true,
          createdAt: true,
          document: {
            select: {
              id: true,
              title: true,
              documentNumber: true,
              documentType: true,
            },
          },
          sender: { select: { id: true, username: true } },
        },
      }),
      this.prisma.document.findMany({
        where: readable,
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          documentType: true,
          documentNumber: true,
          title: true,
          subject: true,
          status: true,
          documentDate: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.activityLog.findMany({
        where: { actorId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          createdAt: true,
        },
      }),
      this.prisma.document.findMany({
        where: rangeWhere,
        select: { createdAt: true, documentType: true },
      }),
    ]);

    const byType = Object.fromEntries(
      Object.values(DocumentType).map((type, index) => [type, typeCounts[index]]),
    ) as Record<DocumentType, number>;
    const byStatus = Object.fromEntries(
      Object.values(DocumentStatus).map((status, index) => [
        status,
        statusCounts[index],
      ]),
    ) as Record<DocumentStatus, number>;

    const admin =
      user.role === UserRole.ADMIN
        ? await this.adminSummary()
        : null;

    return {
      generatedAt: now.toISOString(),
      role: user.role,
      range: {
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        granularity: range.granularity,
      },
      summary: {
        total: totalDocuments,
        byType,
        byStatus,
        incoming,
        outgoing,
      },
      dispositions: {
        received,
        sent,
        pendingReceived,
      },
      recentDocuments,
      recentActivity,
      trends: buildTrendBuckets(range, trendDocuments),
      admin,
    };
  }

  private async adminSummary() {
    const [total, active, disabled, deleted, storage] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { accountStatus: 'ACTIVE' } }),
      this.prisma.user.count({ where: { accountStatus: 'DISABLED' } }),
      this.prisma.user.count({ where: { accountStatus: 'DELETED' } }),
      this.admin.storageSummary(),
    ]);
    return { users: { total, active, disabled, deleted }, storage };
  }
}
