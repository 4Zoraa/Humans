import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import * as crypto from 'crypto';
import { JwtPayload } from '../interfaces';

export function parseDurationMs(value: string, fallbackMs: number): number {
  const match = /^(\d+)\s*(ms|s|m|h|d|w)?$/i.exec(value.trim());
  if (!match) return fallbackMs;
  const amount = Number.parseInt(match[1], 10);
  const unit = (match[2] ?? 'ms').toLowerCase();
  const multipliers: Record<string, number> = {
    ms: 1,
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
    w: 604_800_000,
  };
  return amount * (multipliers[unit] ?? 1);
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async signAccessToken(userId: string, role: UserRole, sessionId: string): Promise<string> {
    const payload: Omit<JwtPayload, 'iat' | 'exp' | 'iss' | 'aud'> = {
      sub: userId,
      role,
      sid: sessionId,
      jti: crypto.randomUUID(),
    };
    return this.jwt.signAsync(payload, {
      expiresIn: this.config.get<string>('jwt.accessTtl', '15m'),
    });
  }

  generateRefreshToken(): string {
    return crypto.randomBytes(48).toString('base64url');
  }

  generateCsrfToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  refreshTtlMs(rememberMe: boolean): number {
    const key = rememberMe ? 'jwt.refreshRememberTtl' : 'jwt.refreshTtl';
    const fallback = rememberMe ? 30 * 86_400_000 : 86_400_000;
    return parseDurationMs(this.config.get<string>(key, rememberMe ? '30d' : '1d'), fallback);
  }

  safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    if (left.length !== right.length) return false;
    return crypto.timingSafeEqual(left, right);
  }
}
