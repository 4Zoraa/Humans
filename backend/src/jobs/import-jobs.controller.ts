import { Controller, Get, Param, Query } from '@nestjs/common';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { JobsService } from './jobs.service';

@Controller('import-jobs')
export class ImportJobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: PaginationQueryDto) {
    return this.jobsService.listImportJobs(user, query);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.getImportJob(user, id);
  }
}
