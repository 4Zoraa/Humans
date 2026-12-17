import { Controller, Get, Res } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Response } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { HealthService } from './health.service';
import { HealthDiagnosticsDto } from './dto/health-response.dto';

@Roles(UserRole.ADMIN)
@Controller('admin/health')
export class HealthAdminController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  async diagnostics(
    @Res({ passthrough: true }) res?: Response,
  ): Promise<HealthDiagnosticsDto> {
    const result = await this.healthService.checkDetailed();
    if (result.status !== 'ok' && res) {
      res.statusCode = 503;
    }
    return result;
  }
}
