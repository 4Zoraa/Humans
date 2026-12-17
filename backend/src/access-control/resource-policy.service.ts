import { Injectable } from '@nestjs/common';
import {
  DispositionType,
  OrganizationProfile,
  OrganizationProfileType,
  Prisma,
} from '@prisma/client';
import { AuthError } from '../common/auth-error';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/interfaces';

export function activeForwardDispositionWhere(
  recipientId: string,
  now: Date,
): Prisma.DispositionWhereInput {
  return {
    recipientId,
    dispositionType: DispositionType.FORWARD,
    revokedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
}

export function readableDocumentWhere(
  userId: string,
  now: Date,
): Prisma.DocumentWhereInput {
  return {
    deletedAt: null,
    OR: [
      { ownerId: userId },
      { dispositions: { some: activeForwardDispositionWhere(userId, now) } },
    ],
  };
}

@Injectable()
export class ResourcePolicyService {
  constructor(private readonly prisma: PrismaService) { }

  async getReadableDocument(user: AuthUser, documentId: string) {
    const document = await this.prisma.document.findFirst({
      where: {
        id: documentId,
        ...readableDocumentWhere(user.id, new Date()),
      },
    });
    if (!document) {
      throw AuthError.notFound('Document not found');
    }
    return document;
  }

  async getOwnedDocument(user: AuthUser, documentId: string) {
    const document = await this.prisma.document.findFirst({
      where: {
        id: documentId,
        ownerId: user.id,
        deletedAt: null,
      },
    });
    if (!document) {
      throw AuthError.notFound('Document not found');
    }
    return document;
  }

  async getReadableFile(user: AuthUser, fileId: string) {
    const now = new Date();
    const file = await this.prisma.documentFile.findFirst({
      where: {
        id: fileId,
        deletedAt: null,
        document: {
          deletedAt: null,
          OR: [
            { ownerId: user.id },
            { dispositions: { some: activeForwardDispositionWhere(user.id, now) } },
          ],
        },
      },
    });
    if (!file) {
      throw AuthError.notFound('File not found');
    }
    return file;
  }

  async getOwnedFile(user: AuthUser, fileId: string) {
    const file = await this.prisma.documentFile.findFirst({
      where: {
        id: fileId,
        deletedAt: null,
        document: {
          deletedAt: null,
          ownerId: user.id,
        },
      },
    });
    if (!file) {
      throw AuthError.notFound('File not found');
    }
    return file;
  }

  async getOwnedRevision(user: AuthUser, revisionId: string) {
    const revision = await this.prisma.documentRevision.findFirst({
      where: {
        id: revisionId,
        document: {
          ownerId: user.id,
          deletedAt: null,
        },
      },
    });
    if (!revision) {
      throw AuthError.notFound('Revision not found');
    }
    return revision;
  }

  async getReadableTemplate(user: AuthUser, templateId: string) {
    const template = await this.prisma.documentTemplate.findFirst({
      where: {
        id: templateId,
        OR: [{ ownerId: user.id }, { isSystemTemplate: true }],
      },
    });
    if (!template) {
      throw AuthError.notFound('Template not found');
    }
    return template;
  }

  async getReadableOrganizationProfile(
    user: AuthUser,
    profileId: string,
  ): Promise<OrganizationProfile> {
    const profile = await this.prisma.organizationProfile.findFirst({
      where: {
        id: profileId,
        OR: [
          { profileType: OrganizationProfileType.MAIN },
          { ownerId: user.id, profileType: OrganizationProfileType.PERSONAL },
        ],
      },
    });
    if (!profile) {
      throw AuthError.notFound('Organization profile not found');
    }
    return profile;
  }

  async getOwnedNotification(user: AuthUser, notificationId: string) {
    const notification = await this.prisma.notification.findFirst({
      where: { id: notificationId, recipientId: user.id },
    });
    if (!notification) {
      throw AuthError.notFound('Notification not found');
    }
    return notification;
  }

  async getOwnedImportJob(user: AuthUser, jobId: string) {
    const job = await this.prisma.importJob.findFirst({
      where: { id: jobId, ownerId: user.id },
    });
    if (!job) {
      throw AuthError.notFound('Import job not found');
    }
    return job;
  }

  async getOwnedExportJob(user: AuthUser, jobId: string) {
    const job = await this.prisma.exportJob.findFirst({
      where: { id: jobId, ownerId: user.id },
    });
    if (!job) {
      throw AuthError.notFound('Export job not found');
    }
    return job;
  }
}
