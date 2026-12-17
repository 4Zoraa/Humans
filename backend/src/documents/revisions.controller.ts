import { Controller, Get, Param, Query } from '@nestjs/common';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RevisionsQueryDto } from './dto';
import { DocumentsService } from './documents.service';

@Controller('revisions')
export class RevisionsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: RevisionsQueryDto) {
    return this.documentsService.listAllRevisions(user, query);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documentsService.getRevision(user, id);
  }
}
