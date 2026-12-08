import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/decorators';
import { HealthService } from './health.service';
import { HealthResponseDto } from './dto/health-response.dto';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  getHealth(): HealthResponseDto {
    return this.healthService.check();
  }
}
