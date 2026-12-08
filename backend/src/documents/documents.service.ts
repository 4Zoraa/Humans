import { Injectable } from '@nestjs/common';
import {
  DocumentFile,
  DocumentRevision,
  Prisma,
} from '@prisma/client';
import {
  readableDocumentWhere,
  ResourcePolicyService,
} from '../access-control/resource-policy.service';
import { AuthUser } from '../auth/interfaces';
import { paginationParams, PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentsQueryDto } from './dto';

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
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ResourcePolicyService,
  ) {}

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
}
