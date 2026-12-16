import { Injectable } from '@nestjs/common';
import {
  DocumentStatus,
  DocumentType,
  JobStatus,
  Prisma,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { ResourcePolicyService } from '../access-control/resource-policy.service';
import { AuthUser } from '../auth/interfaces';
import { AuthError } from '../common/auth-error';
import { paginationParams, PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { UploadedFile } from '../documents/dto';
import { ExcelService, ExportDocumentRow, RawImportRow } from '../excel/excel.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReportQueryDto } from '../reports/dto';
import {
  buildDocumentReportWhere,
  DocumentReportFilters,
} from '../reports/report-filters';

const MAX_IMPORT_ROWS = 1_000;
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_PREVIEW_ROWS = 100;
const MAX_EXPORT_ROWS = 10_000;

interface NormalizedImportRow {
  rowNumber: number;
  documentType: DocumentType;
  documentNumber: string | null;
  title: string;
  subject: string | null;
  description: string | null;
  content: string | null;
  senderName: string | null;
  recipientName: string | null;
  documentDate: string | null;
  receivedDate: string | null;
  status: DocumentStatus;
}

export interface PreviewRowResult {
  rowNumber: number;
  status: 'VALID' | 'DUPLICATE' | 'ERROR';
  reason?: string;
  data?: Partial<NormalizedImportRow> & {
    documentType?: DocumentType | null;
    status?: DocumentStatus;
  };
}

interface ImportPreviewMetadata {
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  rows: NormalizedImportRow[];
  preview: PreviewRowResult[];
}

const DOCUMENT_TYPE_ALIASES: Record<string, DocumentType> = {
  SURAT_MASUK: DocumentType.INCOMING_LETTER,
  MASUK: DocumentType.INCOMING_LETTER,
  INCOMING: DocumentType.INCOMING_LETTER,
  SURAT_KELUAR: DocumentType.OUTGOING_LETTER,
  KELUAR: DocumentType.OUTGOING_LETTER,
  OUTGOING: DocumentType.OUTGOING_LETTER,
  SURAT_INTERNAL: DocumentType.INTERNAL_LETTER,
  INTERNAL: DocumentType.INTERNAL_LETTER,
  LAINNYA: DocumentType.OTHER,
  LAIN: DocumentType.OTHER,
  OTHER: DocumentType.OTHER,
  LAPORAN: DocumentType.REPORT,
  REPORT: DocumentType.REPORT,
  DATA_ADMINISTRATIF: DocumentType.ADMINISTRATIVE_DATA,
  ADMINISTRASI: DocumentType.ADMINISTRATIVE_DATA,
  ADMINISTRATIVE: DocumentType.ADMINISTRATIVE_DATA,
};

const STATUS_ALIASES: Record<string, DocumentStatus> = {
  DRAFT: DocumentStatus.DRAFT,
  DRAF: DocumentStatus.DRAFT,
  RANCANGAN: DocumentStatus.DRAFT,
  ACTIVE: DocumentStatus.ACTIVE,
  AKTIF: DocumentStatus.ACTIVE,
  ARCHIVED: DocumentStatus.ARCHIVED,
  ARSIP: DocumentStatus.ARCHIVED,
  DIARSIPKAN: DocumentStatus.ARCHIVED,
};

function normalizeEnumKey(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

function normalizeDocumentType(value?: string): DocumentType | null {
  if (!value || !value.trim()) return null;
  const key = normalizeEnumKey(value);
  if ((Object.values(DocumentType) as string[]).includes(key)) {
    return key as DocumentType;
  }
  return DOCUMENT_TYPE_ALIASES[key] ?? null;
}

function normalizeStatus(value?: string): DocumentStatus | null {
  if (!value || !value.trim()) return DocumentStatus.DRAFT;
  const key = normalizeEnumKey(value);
  if ((Object.values(DocumentStatus) as string[]).includes(key)) {
    return key as DocumentStatus;
  }
  return STATUS_ALIASES[key] ?? null;
}

function parseDateOnly(
  value?: string,
): { ok: true; value: string | null } | { ok: false } {
  if (!value || !value.trim()) return { ok: true, value: null };
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}T00:00:00.000Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === trimmed) {
      return { ok: true, value: trimmed };
    }
    return { ok: false };
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return { ok: false };
  return { ok: true, value: parsed.toISOString().slice(0, 10) };
}

function isoDate(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function documentKey(row: {
  documentNumber?: string | null;
  documentType: string;
  title: string;
  documentDate?: string | null;
}): string {
  const number = row.documentNumber?.trim();
  if (number) return `n:${number}`;
  return `t:${row.documentType}|${row.title.trim().toLowerCase()}|${row.documentDate ?? ''}`;
}

function toDbDate(value: string | null): Date | null {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ResourcePolicyService,
    private readonly audit: AuditService,
    private readonly excel: ExcelService,
  ) { }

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

  async deleteImportJob(user: AuthUser, jobId: string) {
    const job = await this.policy.getOwnedImportJob(user, jobId);
    await this.prisma.importJob.delete({ where: { id: job.id } });
    await this.audit.record({
      actorId: user.id,
      action: 'IMPORT_JOB_DELETED',
      entityType: 'ImportJob',
      entityId: job.id,
      metadata: { status: job.status },
    });
    return { success: true, id: job.id };
  }

  async deleteExportJob(user: AuthUser, jobId: string) {
    const job = await this.policy.getOwnedExportJob(user, jobId);
    await this.prisma.exportJob.delete({ where: { id: job.id } });
    await this.audit.record({
      actorId: user.id,
      action: 'EXPORT_JOB_DELETED',
      entityType: 'ExportJob',
      entityId: job.id,
      metadata: { status: job.status },
    });
    return { success: true, id: job.id };
  }

  // --- Excel import ---------------------------------------------------------

  async previewImport(user: AuthUser, file?: UploadedFile) {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw AuthError.badRequest('FILE_REQUIRED', 'Pilih file Excel terlebih dahulu.');
    }
    if (file.size && file.size > MAX_IMPORT_BYTES) {
      throw AuthError.badRequest(
        'FILE_TOO_LARGE',
        'Ukuran file melebihi batas 10 MB.',
      );
    }

    const parsed = await this.excel.parseDocumentWorkbook(file.buffer);
    if (parsed.totalRows === 0) {
      throw AuthError.badRequest(
        'IMPORT_INVALID_FILE',
        'File Excel tidak memiliki baris data yang dapat diimpor.',
      );
    }
    if (parsed.totalRows > MAX_IMPORT_ROWS) {
      throw AuthError.badRequest(
        'IMPORT_TOO_MANY_ROWS',
        `Jumlah baris melebihi batas ${MAX_IMPORT_ROWS} baris per impor.`,
      );
    }

    const metadata = await this.buildImportPreview(user.id, parsed.rows);
    const filename = file.originalname?.trim() || 'import.xlsx';
    const job = await this.prisma.importJob.create({
      data: {
        ownerId: user.id,
        status: JobStatus.PENDING,
        filename,
        resultMetadata: metadata as unknown as Prisma.InputJsonValue,
      },
    });

    await this.audit.record({
      actorId: user.id,
      action: 'IMPORT_JOB_PREVIEWED',
      entityType: 'ImportJob',
      entityId: job.id,
      metadata: {
        filename,
        totalRows: metadata.totalRows,
        validRows: metadata.validRows,
        duplicateRows: metadata.duplicateRows,
        errorRows: metadata.errorRows,
      },
    });

    return {
      jobId: job.id,
      filename,
      totalRows: metadata.totalRows,
      validRows: metadata.validRows,
      duplicateRows: metadata.duplicateRows,
      errorRows: metadata.errorRows,
      preview: metadata.preview.slice(0, MAX_PREVIEW_ROWS),
    };
  }

  async commitImport(user: AuthUser, jobId: string) {
    const job = await this.policy.getOwnedImportJob(user, jobId);
    if (job.status !== JobStatus.PENDING) {
      throw AuthError.conflict(
        'IMPORT_ALREADY_COMMITTED',
        'Job impor ini sudah diproses sebelumnya.',
      );
    }

    const metadata = (job.resultMetadata ?? {}) as unknown as ImportPreviewMetadata;
    const rows = Array.isArray(metadata.rows) ? metadata.rows : [];

    // Atomically claim the job by transitioning it out of PENDING. The
    // affected-row count is authoritative: exactly one concurrent caller can
    // flip PENDING -> PROCESSING, and only that caller may continue. The
    // conditional updateMany is required because a surrounding transaction
    // alone does not prevent two workers from reading the same PENDING row.
    const claim = await this.prisma.importJob.updateMany({
      where: { id: job.id, ownerId: user.id, status: JobStatus.PENDING },
      data: { status: JobStatus.PROCESSING },
    });
    if (claim.count !== 1) {
      throw AuthError.conflict(
        'IMPORT_ALREADY_COMMITTED',
        'Job impor ini sudah diproses sebelumnya.',
      );
    }

    const now = new Date();
    try {
      const existingKeys = await this.loadExistingKeys(user.id, rows);
      const seen = new Set<string>();
      const toCreate: NormalizedImportRow[] = [];
      let duplicatesSkipped = 0;

      for (const row of rows) {
        const key = documentKey(row);
        if (seen.has(key) || existingKeys.has(key)) {
          duplicatesSkipped += 1;
          continue;
        }
        seen.add(key);
        toCreate.push(row);
      }

      return await this.prisma.$transaction(async (tx) => {
        if (toCreate.length > 0) {
          await tx.document.createMany({
            data: toCreate.map((row) => ({
              ownerId: user.id,
              documentType: row.documentType,
              documentNumber: row.documentNumber,
              title: row.title,
              subject: row.subject,
              description: row.description,
              content: row.content,
              senderName: row.senderName,
              recipientName: row.recipientName,
              documentDate: toDbDate(row.documentDate),
              receivedDate: toDbDate(row.receivedDate),
              status: row.status,
            })),
          });
        }

        const summary = {
          totalRows: metadata.totalRows ?? rows.length,
          validRows: metadata.validRows ?? rows.length,
          duplicateRows: metadata.duplicateRows ?? 0,
          errorRows: metadata.errorRows ?? 0,
          imported: toCreate.length,
          duplicatesSkipped,
          committedAt: now.toISOString(),
        };
        const updated = await tx.importJob.update({
          where: { id: job.id },
          data: {
            status: JobStatus.COMPLETED,
            completedAt: now,
            resultMetadata: summary as unknown as Prisma.InputJsonValue,
          },
        });

        await this.audit.record(
          {
            actorId: user.id,
            action: 'IMPORT_JOB_COMMITTED',
            entityType: 'ImportJob',
            entityId: job.id,
            metadata: summary,
          },
          tx,
        );

        return {
          success: true,
          jobId: job.id,
          status: updated.status,
          imported: toCreate.length,
          duplicatesSkipped,
          totalRows: summary.totalRows,
        };
      });
    } catch (error) {
      // The transaction rolled back any partial writes. Release the claim by
      // recording the terminal failure state so the job is not left stuck.
      await this.prisma.importJob.updateMany({
        where: { id: job.id, status: JobStatus.PROCESSING },
        data: {
          status: JobStatus.FAILED,
          completedAt: new Date(),
          resultMetadata: {
            ...metadata,
            error: error instanceof Error ? error.message : String(error),
          } as unknown as Prisma.InputJsonValue,
        },
      });
      throw error;
    }
  }

  private async buildImportPreview(
    ownerId: string,
    rawRows: RawImportRow[],
  ): Promise<ImportPreviewMetadata> {
    const normalized: NormalizedImportRow[] = [];
    const results: PreviewRowResult[] = [];
    let errorRows = 0;

    for (const entry of rawRows) {
      const values = entry.values;
      const errors: string[] = [];

      const documentType = normalizeDocumentType(values.documentType);
      if (!documentType) {
        errors.push(
          values.documentType
            ? `Jenis dokumen "${values.documentType}" tidak dikenali.`
            : 'Jenis dokumen wajib diisi.',
        );
      }

      const title = (values.title ?? '').trim();
      if (!title) errors.push('Judul wajib diisi.');

      const status = normalizeStatus(values.status);
      if (status === null) {
        errors.push(`Status "${values.status}" tidak dikenali.`);
      }

      const documentDate = parseDateOnly(values.documentDate);
      if (!documentDate.ok) errors.push('Tanggal dokumen tidak valid.');
      const receivedDate = parseDateOnly(values.receivedDate);
      if (!receivedDate.ok) errors.push('Tanggal diterima tidak valid.');

      const base = {
        rowNumber: entry.rowNumber,
        documentType,
        documentNumber: values.documentNumber?.trim() || null,
        title,
        subject: values.subject?.trim() || null,
        description: values.description?.trim() || null,
        content: values.content?.trim() || null,
        senderName: values.senderName?.trim() || null,
        recipientName: values.recipientName?.trim() || null,
        documentDate: documentDate.ok ? documentDate.value : null,
        receivedDate: receivedDate.ok ? receivedDate.value : null,
        status: status ?? DocumentStatus.DRAFT,
      };

      if (errors.length > 0) {
        errorRows += 1;
        results.push({
          rowNumber: entry.rowNumber,
          status: 'ERROR',
          reason: errors.join(' '),
          data: base,
        });
        continue;
      }

      const row = base as NormalizedImportRow;
      normalized.push(row);
      results.push({ rowNumber: entry.rowNumber, status: 'VALID', data: row });
    }

    const existingKeys = await this.loadExistingKeys(ownerId, normalized);
    const seen = new Set<string>();
    const importable: NormalizedImportRow[] = [];
    let duplicateRows = 0;

    for (const result of results) {
      if (result.status !== 'VALID') continue;
      const row = result.data as NormalizedImportRow;
      const key = documentKey(row);
      if (seen.has(key)) {
        result.status = 'DUPLICATE';
        result.reason = 'Duplikat dengan baris lain di file ini.';
        duplicateRows += 1;
        continue;
      }
      seen.add(key);
      if (existingKeys.has(key)) {
        result.status = 'DUPLICATE';
        result.reason = 'Dokumen dengan kunci yang sama sudah ada.';
        duplicateRows += 1;
        continue;
      }
      importable.push(row);
    }

    return {
      totalRows: rawRows.length,
      validRows: importable.length,
      duplicateRows,
      errorRows,
      rows: importable,
      preview: results,
    };
  }

  private async loadExistingKeys(
    ownerId: string,
    rows: NormalizedImportRow[],
  ): Promise<Set<string>> {
    if (rows.length === 0) return new Set();
    const conditions: Prisma.DocumentWhereInput[] = rows.map((row) =>
      row.documentNumber
        ? { documentNumber: row.documentNumber }
        : {
          documentType: row.documentType,
          title: row.title,
          documentDate: toDbDate(row.documentDate),
        },
    );
    const existing = await this.prisma.document.findMany({
      where: { ownerId, deletedAt: null, OR: conditions },
      select: {
        documentNumber: true,
        documentType: true,
        title: true,
        documentDate: true,
      },
    });
    return new Set(
      existing.map((row) =>
        documentKey({
          documentNumber: row.documentNumber,
          documentType: row.documentType,
          title: row.title,
          documentDate: isoDate(row.documentDate),
        }),
      ),
    );
  }

  // --- Excel export ---------------------------------------------------------

  async createExportJob(user: AuthUser, query: ReportQueryDto) {
    const filters: DocumentReportFilters = {
      from: query.from,
      to: query.to,
      documentType: query.documentType,
      status: query.status,
      search: query.search,
    };
    const where = buildDocumentReportWhere(user.id, filters);
    // Count first and refuse oversized exports before loading any rows. The
    // workbook itself is built once, at download time, from the same filters.
    const documentCount = await this.prisma.document.count({ where });
    if (documentCount > MAX_EXPORT_ROWS) {
      throw AuthError.badRequest(
        'VALIDATION_ERROR',
        `Ekspor melebihi batas ${MAX_EXPORT_ROWS} dokumen. Persempit filter terlebih dahulu.`,
      );
    }

    const now = new Date();
    const filename = `dokumen-${now.toISOString().replace(/[:.]/g, '-')}.xlsx`;
    const job = await this.prisma.exportJob.create({
      data: {
        ownerId: user.id,
        status: JobStatus.COMPLETED,
        filename,
        completedAt: now,
        resultMetadata: {
          filters,
          documentCount,
          generatedAt: now.toISOString(),
        } as unknown as Prisma.InputJsonValue,
      },
    });

    await this.audit.record({
      actorId: user.id,
      action: 'EXPORT_JOB_CREATED',
      entityType: 'ExportJob',
      entityId: job.id,
      metadata: { filename, documentCount },
    });

    return job;
  }

  async downloadExportJob(
    user: AuthUser,
    jobId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const job = await this.policy.getOwnedExportJob(user, jobId);
    if (job.status !== JobStatus.COMPLETED) {
      throw AuthError.conflict(
        'EXPORT_NOT_READY',
        'Ekspor belum selesai diproses.',
      );
    }

    const metadata = (job.resultMetadata ?? {}) as {
      filters?: DocumentReportFilters;
    };
    const where = buildDocumentReportWhere(user.id, metadata.filters ?? {});
    const rows = await this.prisma.document.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: MAX_EXPORT_ROWS + 1,
      select: this.exportSelect(),
    });
    if (rows.length > MAX_EXPORT_ROWS) {
      throw AuthError.badRequest(
        'VALIDATION_ERROR',
        `Ekspor melebihi batas ${MAX_EXPORT_ROWS} dokumen.`,
      );
    }
    const buffer = await this.excel.buildDocumentWorkbook(rows.map(toExportRow));

    // The workbook is generated at download time (never persisted), so the
    // download itself is the auditable event.
    await this.audit.record({
      actorId: user.id,
      action: 'EXPORT_JOB_DOWNLOADED',
      entityType: 'ExportJob',
      entityId: job.id,
      metadata: { filename: job.filename, documentCount: rows.length },
    });

    return {
      buffer,
      filename: job.filename || `dokumen-${new Date().toISOString().slice(0, 10)}.xlsx`,
    };
  }

  private exportSelect(): Prisma.DocumentSelect {
    return {
      documentType: true,
      documentNumber: true,
      title: true,
      subject: true,
      description: true,
      content: true,
      senderName: true,
      recipientName: true,
      documentDate: true,
      receivedDate: true,
      status: true,
    };
  }
}

function toExportRow(row: {
  documentType: DocumentType;
  documentNumber: string | null;
  title: string;
  subject: string | null;
  description: string | null;
  content: string | null;
  senderName: string | null;
  recipientName: string | null;
  documentDate: Date | null;
  receivedDate: Date | null;
  status: DocumentStatus;
}): ExportDocumentRow {
  return {
    documentType: row.documentType,
    documentNumber: row.documentNumber,
    title: row.title,
    subject: row.subject,
    description: row.description,
    content: row.content,
    senderName: row.senderName,
    recipientName: row.recipientName,
    documentDate: row.documentDate,
    receivedDate: row.receivedDate,
    status: row.status,
  };
}
