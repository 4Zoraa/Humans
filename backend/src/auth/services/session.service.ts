import { Injectable } from '@nestjs/common';
import { AccountStatus, Prisma, Session } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthError } from '../../common/auth-error';
import { RequestMeta } from './login-history.service';
import { TokenService } from './token.service';

/** Access-token-only grace window after a refresh-token rotation. */
export const REFRESH_GRACE_MS = 7_000;

export type RotateResult =
  | { status: 'rotated'; session: Session }
  | { status: 'grace'; session: Session };

export type RevokeReason =
  | 'LOGOUT'
  | 'LOGOUT_ALL'
  | 'ROTATED'
  | 'EXPIRED'
  | 'REUSE_DETECTED'
  | 'PASSWORD_CHANGED'
  | 'ADMIN_RESET'
  | 'ACCOUNT_DISABLED'
  | 'ACCOUNT_DELETED';

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
  ) {}

  async create(params: {
    userId: string;
    refreshToken: string;
    rememberMe: boolean;
    meta: RequestMeta;
  }): Promise<Session> {
    const now = new Date();
    const ttlMs = this.tokenService.refreshTtlMs(params.rememberMe);
    const familyExpiresAt = new Date(now.getTime() + ttlMs);
    return this.prisma.session.create({
      data: {
        userId: params.userId,
        tokenHash: this.tokenService.hashToken(params.refreshToken),
        tokenFamily: crypto.randomUUID(),
        rememberMe: params.rememberMe,
        userAgent: params.meta.userAgent,
        ipAddress: params.meta.ipAddress,
        expiresAt: familyExpiresAt,
        familyExpiresAt,
      },
    });
  }

  /**
   * Access-token-only grace for a refresh token that was already rotated.
   *
   * Returns the successor session when the rotation happened within
   * REFRESH_GRACE_MS and the successor is still the single valid lineage,
   * otherwise null. This never creates, updates or rotates sessions and never
   * accepts the old refresh token as a replacement.
   */
  async resolveRefreshGrace(session: Session, now: Date = new Date()): Promise<Session | null> {
    if (!session.revokedAt || session.revokedReason !== 'ROTATED' || !session.replacedByTokenId) {
      return null;
    }
    if (now.getTime() - session.revokedAt.getTime() > REFRESH_GRACE_MS) {
      return null;
    }

    const successor = await this.prisma.session.findUnique({
      where: { id: session.replacedByTokenId },
      include: { user: { select: { accountStatus: true, deletedAt: true } } },
    });

    if (
      !successor ||
      successor.revokedAt ||
      successor.tokenFamily !== session.tokenFamily ||
      successor.expiresAt <= now ||
      successor.familyExpiresAt <= now ||
      successor.user.accountStatus !== AccountStatus.ACTIVE ||
      successor.user.deletedAt
    ) {
      return null;
    }

    return successor;
  }

  async rotate(params: {
    session: Session;
    refreshToken: string;
    meta: RequestMeta;
  }): Promise<RotateResult> {
    const now = new Date();
    const ttlMs = this.tokenService.refreshTtlMs(params.session.rememberMe);
    const slidingExpiry = now.getTime() + ttlMs;
    const expiresAt = new Date(
      Math.min(slidingExpiry, params.session.familyExpiresAt.getTime()),
    );

    try {
      const rotated = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.session.updateMany({
          where: { id: params.session.id, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'ROTATED' },
        });

        if (claimed.count === 0) {
          // Another request already rotated this token. Signal a replay so the
          // caller can revoke the family outside this transaction.
          return null;
        }

        const created = await tx.session.create({
          data: {
            userId: params.session.userId,
            tokenHash: this.tokenService.hashToken(params.refreshToken),
            tokenFamily: params.session.tokenFamily,
            rememberMe: params.session.rememberMe,
            userAgent: params.meta.userAgent,
            ipAddress: params.meta.ipAddress,
            expiresAt,
            familyExpiresAt: params.session.familyExpiresAt,
          },
        });

        await tx.session.update({
          where: { id: params.session.id },
          data: { replacedByTokenId: created.id },
        });

        return created;
      });

      if (rotated) {
        return { status: 'rotated', session: rotated };
      }

      // Lost the atomic claim: another request rotated this token first.
      // Re-read outside the transaction because under MySQL REPEATABLE READ
      // the transaction snapshot may not include the winner's commit.
      const current = await this.prisma.session.findUnique({
        where: { id: params.session.id },
      });
      const grace = current ? await this.resolveRefreshGrace(current) : null;
      if (grace) {
        return { status: 'grace', session: grace };
      }

      await this.revokeFamily(params.session.tokenFamily, 'REUSE_DETECTED');
      throw AuthError.unauthorized('SESSION_REVOKED', 'Session is no longer valid');
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        throw AuthError.unauthorized('SESSION_REVOKED', 'Session is no longer valid');
      }
      throw error;
    }
  }

  async revoke(sessionId: string, reason: RevokeReason): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  async revokeAll(
    userId: string,
    reason: RevokeReason,
    exceptSessionId?: string,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<number> {
    const result = await tx.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return result.count;
  }

  async revokeFamily(tokenFamily: string, reason: RevokeReason): Promise<void> {
    await this.prisma.session.updateMany({
      where: { tokenFamily, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }
}
