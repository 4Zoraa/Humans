import { Module } from '@nestjs/common';
import { ExcelModule } from '../excel/excel.module';
import { ExportJobsController } from './export-jobs.controller';
import { ImportJobsController } from './import-jobs.controller';
import { JobsService } from './jobs.service';

@Module({
  imports: [ExcelModule],
  controllers: [ImportJobsController, ExportJobsController],
  providers: [JobsService],
})
export class JobsModule {}
