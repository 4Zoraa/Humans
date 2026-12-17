import { Controller, Get, Res } from '@nestjs/common';
import { Response } from 'express';
import { Public } from '../auth/decorators';
import { HealthService } from './health.service';
import { HealthResponseDto } from './dto/health-response.dto';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  async getHealth(
    @Res({ passthrough: true }) res?: Response,
  ): Promise<HealthResponseDto> {
    const result = await this.healthService.check();
    if (result.status !== 'ok' && res) {
      res.statusCode = 503;
    }
    return result;
  }
}
