import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { GoogleDriveController } from './google-drive.controller';
import { GoogleDriveApi } from './google-drive.client';
import { GoogleDriveService } from './google-drive.service';

@Module({
  imports: [SettingsModule],
  controllers: [GoogleDriveController],
  providers: [GoogleDriveApi, GoogleDriveService],
  exports: [GoogleDriveService],
})
export class StorageModule {}
