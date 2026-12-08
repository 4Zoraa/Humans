import { Controller, Get, Param } from '@nestjs/common';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DocumentsService } from './documents.service';

@Controller('revisions')
export class RevisionsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documentsService.getRevision(user, id);
  }
}
