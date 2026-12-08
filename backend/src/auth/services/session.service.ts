import { Injectable } from '@nestjs/common';
import { Prisma, Session } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthError } from '../../common/auth-error';
import { RequestMeta } from './login-history.service';
import { TokenService } from './token.service';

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

  async rotate(params: {
    session: Session;
    refreshToken: string;
    meta: RequestMeta;
  }): Promise<Session> {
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

      if (!rotated) {
        await this.revokeFamily(params.session.tokenFamily, 'REUSE_DETECTED');
        throw AuthError.unauthorized('SESSION_REVOKED', 'Session is no longer valid');
      }

      return rotated;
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

  async revokeAll(userId: string, reason: RevokeReason, exceptSessionId?: string): Promise<number> {
    const result = await this.prisma.session.updateMany({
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
