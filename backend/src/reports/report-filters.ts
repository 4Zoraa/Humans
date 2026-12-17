import { DocumentStatus, DocumentType, Prisma } from '@prisma/client';
import { readableDocumentWhere } from '../access-control/resource-policy.service';
import { AuthError } from '../common/auth-error';

export interface DocumentReportFilters {
  from?: string;
  to?: string;
  documentType?: DocumentType;
  status?: DocumentStatus;
  search?: string;
}

function isDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function toStart(value: string): Date {
  const date = new Date(value);
  if (isDateOnly(value)) date.setUTCHours(0, 0, 0, 0);
  return date;
}

function toEnd(value: string): Date {
  const date = new Date(value);
  if (isDateOnly(value)) date.setUTCHours(23, 59, 59, 999);
  return date;
}

export function buildDocumentReportWhere(
  userId: string,
  filters: DocumentReportFilters,
  now: Date = new Date(),
): Prisma.DocumentWhereInput {
  const range: Prisma.DateTimeFilter = {};
  if (filters.from) range.gte = toStart(filters.from);
  if (filters.to) range.lte = toEnd(filters.to);
  if (range.gte && range.lte && range.gte > range.lte) {
    throw AuthError.badRequest(
      'REPORT_INVALID_RANGE',
      'Rentang tanggal tidak valid: "from" harus sebelum "to".',
    );
  }

  const scoped: Prisma.DocumentWhereInput = {
    ...(range.gte || range.lte ? { createdAt: range } : {}),
    ...(filters.documentType ? { documentType: filters.documentType } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.search
      ? {
          OR: [
            { title: { contains: filters.search } },
            { documentNumber: { contains: filters.search } },
            { subject: { contains: filters.search } },
          ],
        }
      : {}),
  };

  return {
    AND: [readableDocumentWhere(userId, now), scoped],
  };
}
