import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { validateEnvironment } from './config/env.validation';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { AccessControlModule } from './access-control/access-control.module';
import { AuditModule } from './audit/audit.module';
import { UsersModule } from './users/users.module';
import { DocumentsModule } from './documents/documents.module';
import { DispositionsModule } from './dispositions/dispositions.module';
import { TemplatesModule } from './templates/templates.module';
import { NotificationsModule } from './notifications/notifications.module';
import { JobsModule } from './jobs/jobs.module';
import { ExcelModule } from './excel/excel.module';
import { ReportsModule } from './reports/reports.module';
import { OrganizationProfilesModule } from './organization-profiles/organization-profiles.module';
import { AdminModule } from './admin/admin.module';
import { StorageModule } from './storage/storage.module';
import { RetentionModule } from './retention/retention.module';
import { SettingsModule } from './settings/settings.module';
import { DashboardModule } from './dashboard/dashboard.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateEnvironment,
      envFilePath: ['.env', '../.env'],
    }),
    PrismaModule,
    AccessControlModule,
    AuditModule,
    HealthModule,
    AuthModule,
    UsersModule,
    DocumentsModule,
    DispositionsModule,
    TemplatesModule,
    NotificationsModule,
    JobsModule,
    ExcelModule,
    ReportsModule,
    OrganizationProfilesModule,
    AdminModule,
    StorageModule,
    RetentionModule,
    SettingsModule,
    DashboardModule,
  ],
})
export class AppModule {}
