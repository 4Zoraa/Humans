import { Injectable } from '@nestjs/common';
import { LoginEventType } from '@prisma/client';
import { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';

export interface RequestMeta {
  userAgent?: string;
  ipAddress?: string;
}

@Injectable()
export class LoginHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  fromRequest(req: Request): RequestMeta {
    const userAgent = req.headers['user-agent'];
    return {
      userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 512) : undefined,
      ipAddress: req.ip ? req.ip.slice(0, 45) : undefined,
    };
  }

  async record(params: {
    userId?: string | null;
    attemptedUsername?: string | null;
    eventType: LoginEventType;
    meta: RequestMeta;
  }): Promise<void> {
    await this.prisma.loginHistory.create({
      data: {
        userId: params.userId ?? null,
        attemptedUsername: params.attemptedUsername?.slice(0, 191) ?? null,
        eventType: params.eventType,
        userAgent: params.meta.userAgent,
        ipAddress: params.meta.ipAddress,
      },
    });
  }
}
