import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { AccessControlModule } from './access-control/access-control.module';
import { AuditModule } from './audit/audit.module';
import { UsersModule } from './users/users.module';
import { DocumentsModule } from './documents/documents.module';
import { TemplatesModule } from './templates/templates.module';
import { NotificationsModule } from './notifications/notifications.module';
import { JobsModule } from './jobs/jobs.module';
import { OrganizationProfilesModule } from './organization-profiles/organization-profiles.module';
import { AdminModule } from './admin/admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: ['.env', '../.env'],
    }),
    PrismaModule,
    AccessControlModule,
    AuditModule,
    HealthModule,
    AuthModule,
    UsersModule,
    DocumentsModule,
    TemplatesModule,
    NotificationsModule,
    JobsModule,
    OrganizationProfilesModule,
    AdminModule,
  ],
})
export class AppModule {}
