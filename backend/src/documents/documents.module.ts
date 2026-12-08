import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { FilesController } from './files.controller';
import { RevisionsController } from './revisions.controller';

@Module({
  controllers: [DocumentsController, FilesController, RevisionsController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
