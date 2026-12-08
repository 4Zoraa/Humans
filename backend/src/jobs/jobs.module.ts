import { Module } from '@nestjs/common';
import { ExportJobsController } from './export-jobs.controller';
import { ImportJobsController } from './import-jobs.controller';
import { JobsService } from './jobs.service';

@Module({
  controllers: [ImportJobsController, ExportJobsController],
  providers: [JobsService],
})
export class JobsModule {}
