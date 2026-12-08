import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { AccountStatus } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, JwtPayload } from '../interfaces';
import { AuthError } from '../../common/auth-error';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('jwt.accessSecret') as string,
      issuer: config.get<string>('jwt.issuer'),
      audience: config.get<string>('jwt.audience'),
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    if (!payload?.sub || !payload?.sid) {
      throw AuthError.unauthorized('UNAUTHENTICATED', 'Authentication required');
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            role: true,
            accountStatus: true,
            deletedAt: true,
          },
        },
      },
    });

    const now = new Date();
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt <= now ||
      session.familyExpiresAt <= now ||
      session.user.accountStatus !== AccountStatus.ACTIVE ||
      session.user.deletedAt
    ) {
      throw AuthError.unauthorized('SESSION_REVOKED', 'Session is no longer valid');
    }

    return {
      id: session.user.id,
      username: session.user.username,
      role: session.user.role,
      sessionId: session.id,
    };
  }
}

