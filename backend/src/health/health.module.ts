import { Module } from '@nestjs/common';
import { HealthAdminController } from './health-admin.controller';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  controllers: [HealthController, HealthAdminController],
  providers: [HealthService],
  exports: [HealthService],
})
export class HealthModule {}
