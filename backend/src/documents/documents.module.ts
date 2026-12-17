import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { StorageModule } from '../storage/storage.module';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { FilesController } from './files.controller';
import { RevisionsController } from './revisions.controller';
import { MULTIPART_PART_LIMITS, resolveMultipartFileSizeLimit } from './upload-limits';

@Module({
  imports: [
    StorageModule,
    // Hard multipart limits are configured through DI (never read from
    // process.env in a route decorator, which would run before `.env` loads).
    MulterModule.registerAsync({
      useFactory: (config: ConfigService) => ({
        limits: {
          fileSize: resolveMultipartFileSizeLimit(
            config.get<number>('drive.maxUploadBytes', 26_214_400),
          ),
          ...MULTIPART_PART_LIMITS,
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [DocumentsController, FilesController, RevisionsController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
