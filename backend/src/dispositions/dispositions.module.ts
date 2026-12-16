import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { DispositionsController } from './dispositions.controller';
import { DispositionsService } from './dispositions.service';

@Module({
  imports: [NotificationsModule],
  controllers: [DispositionsController],
  providers: [DispositionsService],
})
export class DispositionsModule {}