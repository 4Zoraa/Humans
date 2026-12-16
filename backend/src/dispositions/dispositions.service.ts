import { Injectable } from '@nestjs/common';
import { AccountStatus, Disposition, DispositionStatus, DispositionType, NotificationType, Prisma } from '@prisma/client';
import { AuthError } from '../common/auth-error';
import { paginationParams } from '../common/dto/pagination-query.dto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/interfaces';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateDispositionDto } from './dto';
import { UpdateDispositionDto } from './dto';
import { ListDispositionsQueryDto } from './dto';

@Injectable()
export class DispositionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(user: AuthUser, dto: CreateDispositionDto): Promise<Disposition[]> {
    const document = await this.prisma.document.findFirst({
      where: { id: dto.documentId, ownerId: user.id, deletedAt: null },
    });
    if (!document) {
      throw AuthError.notFound('Document not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const created: Disposition[] = [];

      if (dto.dispositionType === DispositionType.FORWARD) {
        const recipientIds = Array.from(new Set(dto.recipientUserIds ?? [])).filter(
          (recipientId) => recipientId !== user.id,
        );
        if (recipientIds.length > 0) {
          const recipients = await tx.user.findMany({
            where: {
              id: { in: recipientIds },
              accountStatus: AccountStatus.ACTIVE,
              deletedAt: null,
            },
            select: { id: true },
          });
          const found = new Set(recipients.map((recipient) => recipient.id));
          if (recipientIds.some((recipientId) => !found.has(recipientId))) {
            throw AuthError.notFound('Recipient user not found');
          }
        }

        for (const recipientId of recipientIds) {
          const disposition = await tx.disposition.create({
            data: {
              documentId: document.id,
              senderId: user.id,
              recipientId,
              instruction: dto.instruction ?? '',
              dispositionType: DispositionType.FORWARD,
              status: DispositionStatus.PENDING,
              expiresAt: null,
              revokedAt: null,
            },
          });
          await this.audit.record(
            {
              actorId: user.id,
              action: 'DISPOSITION_CREATED',
              entityType: 'Disposition',
              entityId: disposition.id,
              metadata: {
                documentId: document.id,
                dispositionType: DispositionType.FORWARD,
                recipientId,
              },
            },
            tx,
          );
          await this.notifications.notify(
            {
              recipientId,
              title: 'Disposisi diterima',
              message: `Anda menerima disposisi untuk dokumen "${document.title}".`,
              notificationType: NotificationType.DISPOSITION_RECEIVED,
              relatedDocumentId: document.id,
            },
            tx,
          );
          created.push(disposition);
        }
        return created;
      }

      const recipientId = dto.recipientUserIds?.[0] ?? null;
      if (recipientId) {
        const recipient = await tx.user.findFirst({
          where: {
            id: recipientId,
            accountStatus: AccountStatus.ACTIVE,
            deletedAt: null,
          },
          select: { id: true },
        });
        if (!recipient) {
          throw AuthError.notFound('Recipient user not found');
        }
      }
      const disposition = await tx.disposition.create({
        data: {
          documentId: document.id,
          senderId: user.id,
          recipientId,
          instruction: dto.instruction ?? '',
          dispositionType: DispositionType.NOTE,
          status: DispositionStatus.PENDING,
          expiresAt: null,
          revokedAt: null,
        },
      });
      await this.audit.record(
        {
          actorId: user.id,
          action: 'DISPOSITION_CREATED',
          entityType: 'Disposition',
          entityId: disposition.id,
          metadata: {
            documentId: document.id,
            dispositionType: DispositionType.NOTE,
            recipientId,
          },
        },
        tx,
      );
      if (recipientId && recipientId !== user.id) {
        await this.notifications.notify(
          {
            recipientId,
            title: 'Disposisi diterima',
            message: `Anda menerima disposisi untuk dokumen "${document.title}".`,
            notificationType: NotificationType.DISPOSITION_RECEIVED,
            relatedDocumentId: document.id,
          },
          tx,
        );
      }
      created.push(disposition);
      return created;
    });
  }

  async list(user: AuthUser, query: ListDispositionsQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.DispositionWhereInput = {
      OR: [{ senderId: user.id }, { recipientId: user.id }],
      ...(query.status ? { status: query.status } : {}),
      ...(query.dispositionType ? { dispositionType: query.dispositionType } : {}),
      ...(query.documentId ? { documentId: query.documentId } : {}),
      ...(query.recipientId ? { recipientId: query.recipientId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.disposition.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          document: { select: { id: true, title: true } },
          sender: { select: { id: true, username: true } },
          recipient: { select: { id: true, username: true } },
        },
      }),
      this.prisma.disposition.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  async get(user: AuthUser, id: string) {
    const disposition = await this.prisma.disposition.findFirst({
      where: { id },
      include: {
        document: { select: { id: true, title: true } },
        sender: { select: { id: true, username: true } },
        recipient: { select: { id: true, username: true } },
      },
    });
    if (!disposition) {
      throw AuthError.notFound('Disposition not found');
    }
    if (user.id !== disposition.senderId && user.id !== disposition.recipientId) {
      throw AuthError.notFound('Disposition not found');
    }
    return disposition;
  }

  async update(user: AuthUser, id: string, dto: UpdateDispositionDto) {
    const disposition = await this.prisma.disposition.findUnique({ where: { id } });
    if (!disposition) {
      throw AuthError.notFound('Disposition not found');
    }
    const isSender = user.id === disposition.senderId;
    const isRecipient = user.id === disposition.recipientId;
    if (!isSender && !isRecipient) {
      throw AuthError.notFound('Disposition not found');
    }
    if (disposition.revokedAt) {
      throw AuthError.notFound('Disposition not found');
    }

    if (dto.status) {
      if (!isRecipient) {
        throw AuthError.forbidden('FORBIDDEN', 'Only the recipient can update disposition status');
      }
      const allowedTransitions: Partial<Record<DispositionStatus, DispositionStatus[]>> = {
        PENDING: [DispositionStatus.IN_PROGRESS, DispositionStatus.COMPLETED],
        IN_PROGRESS: [DispositionStatus.COMPLETED],
      };
      const nextStatuses = allowedTransitions[disposition.status] ?? [];
      if (!nextStatuses.includes(dto.status)) {
        throw AuthError.badRequest('VALIDATION_ERROR', 'Invalid disposition status transition');
      }
      return this.prisma.$transaction(async (tx) => {
        // Conditional update guards against two concurrent requests advancing
        // the same disposition from the status we validated against.
        const claim = await tx.disposition.updateMany({
          where: {
            id: disposition.id,
            revokedAt: null,
            status: disposition.status,
          },
          data: {
            status: dto.status,
            instruction: dto.instruction ?? disposition.instruction,
          },
        });
        if (claim.count !== 1) {
          throw AuthError.badRequest('VALIDATION_ERROR', 'Invalid disposition status transition');
        }
        const updated = await tx.disposition.findUniqueOrThrow({
          where: { id: disposition.id },
        });
        await this.audit.record(
          {
            actorId: user.id,
            action: 'DISPOSITION_UPDATED',
            entityType: 'Disposition',
            entityId: disposition.id,
            metadata: {
              documentId: disposition.documentId,
              status: dto.status,
              from: disposition.status,
            },
          },
          tx,
        );
        await this.notifications.notify(
          {
            recipientId: disposition.senderId,
            title: 'Status disposisi diperbarui',
            message: `Status disposisi diperbarui menjadi ${dto.status}.`,
            notificationType: NotificationType.DISPOSITION_UPDATED,
            relatedDocumentId: disposition.documentId,
          },
          tx,
        );
        return updated;
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.disposition.update({
        where: { id: disposition.id },
        data: { instruction: dto.instruction ?? disposition.instruction },
      });
      await this.audit.record(
        {
          actorId: user.id,
          action: 'DISPOSITION_UPDATED',
          entityType: 'Disposition',
          entityId: disposition.id,
          metadata: {
            documentId: disposition.documentId,
            dispositionType: disposition.dispositionType,
          },
        },
        tx,
      );
      return updated;
    });
  }

  async revoke(user: AuthUser, id: string) {
    const disposition = await this.prisma.disposition.findUnique({ where: { id } });
    if (!disposition) {
      throw AuthError.notFound('Disposition not found');
    }
    if (user.id !== disposition.senderId) {
      throw AuthError.notFound('Disposition not found');
    }
    if (disposition.revokedAt) {
      return { success: true, id: disposition.id, revokedAt: disposition.revokedAt };
    }
    const revokedAt = new Date();
    return this.prisma.$transaction(async (tx) => {
      // Conditional update makes concurrent revokes idempotent: only the
      // request that flips revokedAt from null records side effects.
      const result = await tx.disposition.updateMany({
        where: { id: disposition.id, revokedAt: null },
        data: { revokedAt },
      });
      const current = await tx.disposition.findUniqueOrThrow({
        where: { id: disposition.id },
      });
      if (result.count === 0) {
        return { success: true, id: current.id, revokedAt: current.revokedAt };
      }
      await this.audit.record(
        {
          actorId: user.id,
          action: 'DISPOSITION_REVOKED',
          entityType: 'Disposition',
          entityId: disposition.id,
          metadata: {
            documentId: disposition.documentId,
            dispositionType: disposition.dispositionType,
          },
        },
        tx,
      );
      if (disposition.recipientId && disposition.recipientId !== user.id) {
        await this.notifications.notify(
          {
            recipientId: disposition.recipientId,
            title: 'Disposisi dicabut',
            message: 'Disposisi dokumen telah dicabut oleh pengirim.',
            notificationType: NotificationType.DISPOSITION_UPDATED,
            relatedDocumentId: disposition.documentId,
          },
          tx,
        );
      }
      return { success: true, id: current.id, revokedAt: current.revokedAt };
    });
  }
}