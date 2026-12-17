import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { UploadedFile as UploadedFileShape } from '../documents/dto';
import { JobsService } from './jobs.service';

@Controller('import-jobs')
export class ImportJobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: PaginationQueryDto) {
    return this.jobsService.listImportJobs(user, query);
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }),
  )
  preview(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file?: UploadedFileShape,
  ) {
    return this.jobsService.previewImport(user, file);
  }

  @Post(':id/commit')
  commit(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.commitImport(user, id);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.getImportJob(user, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.deleteImportJob(user, id);
  }
}
