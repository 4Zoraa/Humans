import { Controller, Get, Param } from '@nestjs/common';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DocumentsService } from './documents.service';

@Controller('files')
export class FilesController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documentsService.getFile(user, id);
  }
}
