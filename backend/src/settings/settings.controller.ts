import { Body, Controller, Get, Put } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/interfaces';
import {
  UpdateAppSettingsDto,
  UpdatePreferencesDto,
  UpdateStorageSettingsDto,
} from './dto';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('app')
  @Public()
  appSettings() {
    return this.settings.getAppSettings();
  }

  @Put('app')
  @Roles(UserRole.ADMIN)
  updateAppSettings(
    @CurrentUser() admin: AuthUser,
    @Body() dto: UpdateAppSettingsDto,
  ) {
    return this.settings.updateAppSettings(admin, dto);
  }

  @Get('storage')
  @Roles(UserRole.ADMIN)
  storageSettings() {
    return this.settings.getStorageSettings();
  }

  @Put('storage')
  @Roles(UserRole.ADMIN)
  updateStorageSettings(
    @CurrentUser() admin: AuthUser,
    @Body() dto: UpdateStorageSettingsDto,
  ) {
    return this.settings.updateStorageThresholds(admin, dto);
  }

  @Get('preferences')
  preferences(@CurrentUser() user: AuthUser) {
    return this.settings.getPreferences(user.id);
  }

  @Put('preferences')
  updatePreferences(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.settings.updatePreferences(user, dto);
  }
}
