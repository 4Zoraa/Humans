import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HealthDiagnosticsDto, HealthResponseDto } from './dto/health-response.dto';

@Injectable()
export class HealthService {
  private readonly startedAt = Date.now();

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthResponseDto> {
    return { status: (await this.isDatabaseUp()) ? 'ok' : 'error' };
  }

  async checkDetailed(): Promise<HealthDiagnosticsDto> {
    const startedAt = Date.now();
    const up = await this.isDatabaseUp();
    return {
      status: up ? 'ok' : 'error',
      service: 'humans-backend',
      database: up ? 'up' : 'down',
      databaseLatencyMs: Math.max(0, Date.now() - startedAt),
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      timestamp: new Date().toISOString(),
    };
  }

  private async isDatabaseUp(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
