import { Injectable } from '@nestjs/common';
import { DocumentStatus, DocumentType } from '@prisma/client';
import { AuthUser } from '../auth/interfaces';
import { PrismaService } from '../prisma/prisma.service';
import { ReportQueryDto } from './dto';
import { buildDocumentReportWhere } from './report-filters';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(user: AuthUser, query: ReportQueryDto) {
    const where = buildDocumentReportWhere(user.id, query);

    const [typeCounts, statusCounts, recent] = await Promise.all([
      Promise.all(
        Object.values(DocumentType).map((documentType) =>
          this.prisma.document.count({
            where: { AND: [where, { documentType }] },
          }),
        ),
      ),
      Promise.all(
        Object.values(DocumentStatus).map((status) =>
          this.prisma.document.count({ where: { AND: [where, { status }] } }),
        ),
      ),
      this.prisma.document.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          documentType: true,
          documentNumber: true,
          title: true,
          subject: true,
          status: true,
          documentDate: true,
          createdAt: true,
        },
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
    const total = statusCounts.reduce((sum, value) => sum + value, 0);

    return {
      generatedAt: new Date().toISOString(),
      range: {
        from: query.from ?? null,
        to: query.to ?? null,
      },
      filters: {
        documentType: query.documentType ?? null,
        status: query.status ?? null,
        search: query.search ?? null,
      },
      total,
      byType,
      byStatus,
      recent,
    };
  }
}
