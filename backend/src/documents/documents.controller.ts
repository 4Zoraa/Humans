import { Controller, Get, Param, Query } from '@nestjs/common';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { DocumentsQueryDto } from './dto';
import { DocumentsService } from './documents.service';

@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: DocumentsQueryDto) {
    return this.documentsService.list(user, query);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documentsService.get(user, id);
  }

  @Get(':id/files')
  listFiles(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.documentsService.listFiles(user, id, query);
  }

  @Get(':id/revisions')
  listRevisions(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.documentsService.listRevisions(user, id, query);
  }
}
