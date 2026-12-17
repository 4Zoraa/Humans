import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DocumentFile,
  DocumentRevision,
  DocumentStatus,
  FileUploadStatus,
  Prisma,
  StorageProvider,
} from '@prisma/client';
import {
  readableDocumentWhere,
  ResourcePolicyService,
} from '../access-control/resource-policy.service';
import { AuthUser } from '../auth/interfaces';
import { AuditService } from '../audit/audit.service';
import { AuthError } from '../common/auth-error';
import { paginationParams, PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { GoogleDriveService } from '../storage/google-drive.service';
import {
  CreateDocumentDto,
  DocumentsQueryDto,
  RevisionsQueryDto,
  UpdateDocumentDto,
  UploadedFile,
} from './dto';
import {
  DEFAULT_ALLOWED_EXTENSIONS,
  DEFAULT_ALLOWED_MIME_TYPES,
  validateUploadFile,
} from './upload-validator';

const DOCUMENT_RETENTION_DAYS = 30;

type FileMetadataSource = Pick<
  DocumentFile,
  | 'id'
  | 'documentId'
  | 'originalFilename'
  | 'mimeType'
  | 'fileSize'
  | 'storageProvider'
  | 'uploadStatus'
  | 'createdAt'
  | 'updatedAt'
  | 'deletedAt'
>;

type RevisionMetadataSource = Pick<
  DocumentRevision,
  | 'id'
  | 'documentId'
  | 'editorId'
  | 'revisionNumber'
  | 'changeSummary'
  | 'createdAt'
>;

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ResourcePolicyService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly drive: GoogleDriveService,
  ) {}

  private get documentRetentionDays(): number {
    return this.config.get<number>('retention.documentRetentionDays', DOCUMENT_RETENTION_DAYS);
  }

  private fileMetadata(file: FileMetadataSource) {
    return {
      id: file.id,
      documentId: file.documentId,
      originalFilename: file.originalFilename,
      mimeType: file.mimeType,
      fileSize: file.fileSize.toString(),
      storageProvider: file.storageProvider,
      uploadStatus: file.uploadStatus,
      createdAt: file.createdAt,
      updatedAt: file.updatedAt,
      deletedAt: file.deletedAt,
    };
  }

  private revisionMetadata(revision: RevisionMetadataSource) {
    return {
      id: revision.id,
      documentId: revision.documentId,
      editorId: revision.editorId,
      revisionNumber: revision.revisionNumber,
      changeSummary: revision.changeSummary,
      createdAt: revision.createdAt,
    };
  }

  async list(user: AuthUser, query: DocumentsQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const filters: Prisma.DocumentWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.documentType ? { documentType: query.documentType } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search } },
              { documentNumber: { contains: query.search } },
            ],
          }
        : {}),
    };
    const where: Prisma.DocumentWhereInput = {
      AND: [readableDocumentWhere(user.id, new Date()), filters],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.document.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          ownerId: true,
          documentType: true,
          documentNumber: true,
          title: true,
          subject: true,
          senderName: true,
          recipientName: true,
          documentDate: true,
          receivedDate: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.document.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  async listDeleted(user: AuthUser, query: PaginationQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.DocumentWhereInput = {
      ownerId: user.id,
      deletedAt: { not: null },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.document.findMany({
        where,
        orderBy: { deletedAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          ownerId: true,
          documentType: true,
          documentNumber: true,
          title: true,
          subject: true,
          senderName: true,
          recipientName: true,
          documentDate: true,
          receivedDate: true,
          status: true,
          deletedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.document.count({ where }),
    ]);

    const retentionDays = this.documentRetentionDays;
    const now = Date.now();
    const items = rows.map((row) => {
      const expiresAt = row.deletedAt
        ? new Date(row.deletedAt.getTime() + retentionDays * 24 * 60 * 60 * 1000)
        : null;
      const daysRemaining = expiresAt
        ? Math.max(0, Math.ceil((expiresAt.getTime() - now) / (24 * 60 * 60 * 1000)))
        : null;
      return { ...row, expiresAt, daysRemaining, retentionDays };
    });

    return { items, page, limit, total, retentionDays };
  }

  async create(user: AuthUser, dto: CreateDocumentDto) {
    if (
      dto.status &&
      dto.status !== DocumentStatus.DRAFT &&
      dto.status !== DocumentStatus.ACTIVE
    ) {
      throw AuthError.badRequest(
        'VALIDATION_ERROR',
        'A new document must start as DRAFT or ACTIVE',
      );
    }
    const document = await this.prisma.document.create({
      data: {
        ownerId: user.id,
        documentType: dto.documentType,
        documentNumber: dto.documentNumber ?? null,
        title: dto.title,
        subject: dto.subject ?? null,
        description: dto.description ?? null,
        content: dto.content ?? null,
        senderName: dto.senderName ?? null,
        recipientName: dto.recipientName ?? null,
        documentDate: dto.documentDate ? new Date(dto.documentDate) : null,
        receivedDate: dto.receivedDate ? new Date(dto.receivedDate) : null,
        status: dto.status ?? DocumentStatus.DRAFT,
      },
    });
    await this.audit.record({
      actorId: user.id,
      action: 'DOCUMENT_CREATED',
      entityType: 'Document',
      entityId: document.id,
      metadata: { documentType: document.documentType, status: document.status },
    });
    return document;
  }

  async update(user: AuthUser, documentId: string, dto: UpdateDocumentDto) {
    const document = await this.policy.getOwnedDocument(user, documentId);
    if (dto.status === DocumentStatus.DELETED) {
      throw AuthError.badRequest(
        'VALIDATION_ERROR',
        'Use DELETE to remove a document',
      );
    }

    const data: Prisma.DocumentUncheckedUpdateInput = {};
    if (dto.documentType) data.documentType = dto.documentType;
    if (dto.title !== undefined) {
      if (!dto.title) {
        throw AuthError.badRequest('VALIDATION_ERROR', 'Title cannot be empty');
      }
      data.title = dto.title;
    }
    if (dto.documentNumber !== undefined) data.documentNumber = dto.documentNumber;
    if (dto.subject !== undefined) data.subject = dto.subject;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.content !== undefined) data.content = dto.content;
    if (dto.senderName !== undefined) data.senderName = dto.senderName;
    if (dto.recipientName !== undefined) data.recipientName = dto.recipientName;
    if (dto.documentDate !== undefined) {
      data.documentDate = dto.documentDate ? new Date(dto.documentDate) : null;
    }
    if (dto.receivedDate !== undefined) {
      data.receivedDate = dto.receivedDate ? new Date(dto.receivedDate) : null;
    }
    if (dto.status) data.status = dto.status;

    const contentChanged =
      dto.content !== undefined && dto.content !== document.content;

    const updated = await this.updateWithRevision(
      document.id,
      data,
      contentChanged,
      user.id,
      dto.changeSummary ?? null,
    );

    await this.audit.record({
      actorId: user.id,
      action: 'DOCUMENT_UPDATED',
      entityType: 'Document',
      entityId: document.id,
      metadata: {
        documentType: updated.documentType,
        status: updated.status,
        revisionCreated: contentChanged,
      },
    });
    return updated;
  }

  private async updateWithRevision(
    documentId: string,
    data: Prisma.DocumentUncheckedUpdateInput,
    contentChanged: boolean,
    editorId: string,
    changeSummary: string | null,
  ) {
    const run = () =>
      this.prisma.$transaction(async (tx) => {
        const updated = await tx.document.update({
          where: { id: documentId },
          data,
        });
        if (contentChanged) {
          const latest = await tx.documentRevision.findFirst({
            where: { documentId },
            orderBy: { revisionNumber: 'desc' },
            select: { revisionNumber: true },
          });
          await tx.documentRevision.create({
            data: {
              documentId,
              editorId,
              revisionNumber: (latest?.revisionNumber ?? 0) + 1,
              contentSnapshot: updated.content ?? '',
              changeSummary,
            },
          });
        }
        return updated;
      });

    try {
      return await run();
    } catch (error) {
      // Concurrent edits can race on UNIQUE(document_id, revision_number); retry once.
      if (
        contentChanged &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return run();
      }
      throw error;
    }
  }

  async softDelete(user: AuthUser, documentId: string) {
    const document = await this.policy.getOwnedDocument(user, documentId);
    const now = new Date();
    const retentionDays = this.documentRetentionDays;
    const expiresAt = new Date(now.getTime() + retentionDays * 24 * 60 * 60 * 1000);
    await this.prisma.$transaction(async (tx) => {
      await tx.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.DELETED, deletedAt: now },
      });
      await tx.documentFile.updateMany({
        where: { documentId: document.id, deletedAt: null },
        data: { deletedAt: now },
      });
      await tx.disposition.updateMany({
        where: { documentId: document.id, revokedAt: null },
        data: { revokedAt: now },
      });
    });
    await this.audit.record({
      actorId: user.id,
      action: 'DOCUMENT_DELETED',
      entityType: 'Document',
      entityId: document.id,
      metadata: {
        documentType: document.documentType,
        retentionDays,
      },
    });
    return {
      success: true,
      id: document.id,
      status: DocumentStatus.DELETED,
      deletedAt: now,
      expiresAt,
      retentionDays,
    };
  }

  async restore(user: AuthUser, documentId: string) {
    const document = await this.prisma.document.findFirst({
      where: {
        id: documentId,
        ownerId: user.id,
        deletedAt: { not: null },
      },
    });
    if (!document) {
      throw AuthError.notFound('Document not found');
    }
    const deletedAt = document.deletedAt;
    const restored = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.DRAFT, deletedAt: null },
      });
      if (deletedAt) {
        await tx.documentFile.updateMany({
          where: { documentId: document.id, deletedAt },
          data: { deletedAt: null },
        });
      }
      return updated;
    });
    await this.audit.record({
      actorId: user.id,
      action: 'DOCUMENT_RESTORED',
      entityType: 'Document',
      entityId: document.id,
      metadata: { documentType: restored.documentType },
    });
    return restored;
  }

  get(user: AuthUser, documentId: string) {
    return this.policy.getReadableDocument(user, documentId);
  }

  async listFiles(user: AuthUser, documentId: string, query: PaginationQueryDto) {
    const document = await this.policy.getReadableDocument(user, documentId);
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.DocumentFileWhereInput = {
      documentId: document.id,
      deletedAt: null,
    };
    const [files, total] = await this.prisma.$transaction([
      this.prisma.documentFile.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.documentFile.count({ where }),
    ]);
    return {
      items: files.map((file) => this.fileMetadata(file)),
      page,
      limit,
      total,
    };
  }

  async getFile(user: AuthUser, fileId: string) {
    const file = await this.policy.getReadableFile(user, fileId);
    return this.fileMetadata(file);
  }

  /** Uploads an attachment to the connected Drive and records its metadata. */
  async uploadFile(user: AuthUser, documentId: string, file?: UploadedFile) {
    const document = await this.policy.getOwnedDocument(user, documentId);
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw AuthError.badRequest('FILE_REQUIRED', 'A file is required');
    }
    const maxBytes = this.config.get<number>('drive.maxUploadBytes', 26_214_400);
    if (file.buffer.length > maxBytes) {
      throw AuthError.withStatus(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'FILE_TOO_LARGE',
        `File exceeds the ${Math.floor(maxBytes / (1024 * 1024))} MB limit`,
      );
    }
    const validation = validateUploadFile({
      buffer: file.buffer,
      filename: file.originalname,
      declaredMimeType: file.mimetype,
      allowedExtensions: this.config.get<string[]>(
        'uploads.allowedExtensions',
        [...DEFAULT_ALLOWED_EXTENSIONS],
      ),
      allowedMimeTypes: this.config.get<string[]>(
        'uploads.allowedMimeTypes',
        [...DEFAULT_ALLOWED_MIME_TYPES],
      ),
    });
    await this.drive.assertStorageReady();

    const originalFilename = (file.originalname || 'file').slice(0, 255);
    const mimeType = validation.mimeType.slice(0, 128);

    const row = await this.prisma.documentFile.create({
      data: {
        documentId: document.id,
        ownerId: document.ownerId,
        originalFilename,
        mimeType,
        fileSize: BigInt(file.buffer.length),
        storageProvider: StorageProvider.GOOGLE_DRIVE,
        uploadStatus: FileUploadStatus.PENDING,
      },
    });

    try {
      const result = await this.drive.uploadDocumentFile({
        documentId: document.id,
        ownerId: document.ownerId,
        originalFilename,
        mimeType,
        content: file.buffer,
      });
      const updated = await this.prisma.documentFile.update({
        where: { id: row.id },
        data: {
          externalFileId: result.externalFileId,
          uploadStatus: FileUploadStatus.UPLOADED,
          fileSize: BigInt(result.size),
        },
      });
      await this.audit.record({
        actorId: user.id,
        action: 'FILE_UPLOADED',
        entityType: 'DocumentFile',
        entityId: row.id,
        metadata: {
          documentId: document.id,
          uploadStatus: FileUploadStatus.UPLOADED,
          bytes: file.buffer.length,
        },
      });
      return this.fileMetadata(updated);
    } catch (error) {
      await this.prisma.documentFile
        .update({
          where: { id: row.id },
          data: { uploadStatus: FileUploadStatus.FAILED },
        })
        .catch(() => undefined);
      this.logger.warn(
        `Upload failed for document ${document.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw error;
    }
  }

  /** Streams the attachment bytes back through the API (never exposes Drive URLs). */
  async downloadFile(user: AuthUser, fileId: string) {
    const file = await this.policy.getReadableFile(user, fileId);
    if (!file.externalFileId) {
      throw AuthError.withStatus(
        HttpStatus.NOT_FOUND,
        'DRIVE_FILE_MISSING',
        'File is not available in Google Drive',
      );
    }
    const { content, mimeType } = await this.drive.downloadDocumentFile(
      file.externalFileId,
    );
    return {
      content,
      mimeType: file.mimeType || mimeType,
      originalFilename: file.originalFilename,
    };
  }

  /** Soft-deletes the record and best-effort trashes the Drive-side file. */
  async deleteFile(user: AuthUser, fileId: string) {
    const file = await this.policy.getOwnedFile(user, fileId);
    const now = new Date();
    await this.prisma.documentFile.update({
      where: { id: file.id },
      data: { deletedAt: now, uploadStatus: FileUploadStatus.DELETED },
    });

    if (file.externalFileId) {
      try {
        await this.drive.trashDocumentFile(file.externalFileId);
      } catch (error) {
        // DB deletion is authoritative; sync will reconcile the Drive side later.
        this.logger.warn(
          `Drive trash failed for file ${file.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    await this.audit.record({
      actorId: user.id,
      action: 'FILE_DELETED',
      entityType: 'DocumentFile',
      entityId: file.id,
      metadata: {
        documentId: file.documentId,
        uploadStatus: FileUploadStatus.DELETED,
      },
    });
    return { success: true, id: file.id, deletedAt: now };
  }

  async listRevisions(
    user: AuthUser,
    documentId: string,
    query: PaginationQueryDto,
  ) {
    const document = await this.policy.getOwnedDocument(user, documentId);
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.DocumentRevisionWhereInput = {
      documentId: document.id,
    };
    const [revisions, total] = await this.prisma.$transaction([
      this.prisma.documentRevision.findMany({
        where,
        orderBy: { revisionNumber: 'desc' },
        skip,
        take,
        select: {
          id: true,
          documentId: true,
          editorId: true,
          revisionNumber: true,
          changeSummary: true,
          createdAt: true,
        },
      }),
      this.prisma.documentRevision.count({ where }),
    ]);
    return {
      items: revisions.map((revision) => this.revisionMetadata(revision)),
      page,
      limit,
      total,
    };
  }

  async getRevision(user: AuthUser, revisionId: string) {
    const revision = await this.policy.getOwnedRevision(user, revisionId);
    return {
      ...this.revisionMetadata(revision),
      contentSnapshot: revision.contentSnapshot,
    };
  }

  async listAllRevisions(user: AuthUser, query: RevisionsQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.DocumentRevisionWhereInput = {
      document: { ownerId: user.id, deletedAt: null },
      ...(query.documentId ? { documentId: query.documentId } : {}),
    };
    const [revisions, total] = await this.prisma.$transaction([
      this.prisma.documentRevision.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          documentId: true,
          editorId: true,
          revisionNumber: true,
          changeSummary: true,
          createdAt: true,
          document: { select: { title: true } },
          editor: { select: { username: true } },
        },
      }),
      this.prisma.documentRevision.count({ where }),
    ]);
    return {
      items: revisions.map((revision) => ({
        ...this.revisionMetadata(revision),
        documentTitle: revision.document.title,
        editorUsername: revision.editor.username,
      })),
      page,
      limit,
      total,
    };
  }
}
