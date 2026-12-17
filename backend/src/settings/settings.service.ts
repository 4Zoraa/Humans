import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/interfaces';
import { AuthError } from '../common/auth-error';
import { PrismaService } from '../prisma/prisma.service';
import {
  APP_BRANDING_KEY,
  AppSettings,
  DEFAULT_APP_SETTINGS,
  DEFAULT_STORAGE_THRESHOLDS,
  DEFAULT_USER_PREFERENCES,
  SafeStorageSettings,
  StorageLastSync,
  StorageThresholds,
  STORAGE_LAST_SYNC_KEY,
  STORAGE_THRESHOLDS_KEY,
  UserPreferences,
} from './settings.constants';
import {
  UpdateAppSettingsDto,
  UpdatePreferencesDto,
  UpdateStorageSettingsDto,
} from './dto';
import {
  asRecord,
  mergeAppSettings,
  mergeStorageThresholds,
} from './settings.util';

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async getSetting(key: string) {
    return this.prisma.systemSetting.findUnique({ where: { key } });
  }

  private async writeSetting(key: string, value: Prisma.InputJsonValue) {
    return this.prisma.systemSetting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
  }

  // ---------------------------------------------------------------------------
  // Application branding
  // ---------------------------------------------------------------------------

  async getAppSettings(): Promise<AppSettings> {
    const setting = await this.getSetting(APP_BRANDING_KEY);
    if (!setting) return { ...DEFAULT_APP_SETTINGS };
    return mergeAppSettings(setting.value, setting.updatedAt);
  }

  async updateAppSettings(
    admin: AuthUser,
    dto: UpdateAppSettingsDto,
  ): Promise<AppSettings> {
    const current = await this.getAppSettings();
    const { updatedAt: _updatedAt, ...currentValues } = current;
    const next = {
      ...currentValues,
      ...Object.fromEntries(
        Object.entries(dto).filter(([, value]) => value !== undefined),
      ),
    };
    const setting = await this.writeSetting(
      APP_BRANDING_KEY,
      next as unknown as Prisma.InputJsonValue,
    );
    await this.audit.record({
      actorId: admin.id,
      action: 'APP_SETTINGS_UPDATED',
      entityType: 'SystemSetting',
      entityId: null,
      metadata: { key: APP_BRANDING_KEY, fields: Object.keys(dto) },
    });
    return mergeAppSettings(setting.value, setting.updatedAt);
  }

  // ---------------------------------------------------------------------------
  // Storage thresholds and last synchronization
  // ---------------------------------------------------------------------------

  async getStorageThresholds(): Promise<StorageThresholds> {
    const setting = await this.getSetting(STORAGE_THRESHOLDS_KEY);
    if (!setting) return { ...DEFAULT_STORAGE_THRESHOLDS };
    return mergeStorageThresholds(setting.value, setting.updatedAt);
  }

  async updateStorageThresholds(
    admin: AuthUser,
    dto: UpdateStorageSettingsDto,
  ): Promise<StorageThresholds> {
    const current = await this.getStorageThresholds();
    const warning = dto.warning ?? current.warning;
    const critical = dto.critical ?? current.critical;
    if (critical <= warning) {
      throw AuthError.badRequest(
        'VALIDATION_ERROR',
        'Critical threshold must be greater than warning threshold',
      );
    }
    const setting = await this.writeSetting(STORAGE_THRESHOLDS_KEY, {
      warning,
      critical,
    });
    await this.audit.record({
      actorId: admin.id,
      action: 'STORAGE_SETTINGS_UPDATED',
      entityType: 'SystemSetting',
      entityId: null,
      metadata: { key: STORAGE_THRESHOLDS_KEY, warning, critical },
    });
    return mergeStorageThresholds(setting.value, setting.updatedAt);
  }

  async getLastSync(): Promise<StorageLastSync | null> {
    const setting = await this.getSetting(STORAGE_LAST_SYNC_KEY);
    if (!setting) return null;
    const value = asRecord(setting.value);
    const syncedAt = new Date(String(value.syncedAt));
    if (Number.isNaN(syncedAt.getTime())) return null;
    return {
      syncedAt,
      compared: Number(value.compared) || 0,
      updated: Number(value.updated) || 0,
      missingInDrive: Number(value.missingInDrive) || 0,
      orphanedInDrive: Number(value.orphanedInDrive) || 0,
      stalePending: Number(value.stalePending) || 0,
    };
  }

  async recordLastSync(result: Omit<StorageLastSync, 'syncedAt'>) {
    return this.writeSetting(STORAGE_LAST_SYNC_KEY, {
      syncedAt: new Date().toISOString(),
      compared: result.compared,
      updated: result.updated,
      missingInDrive: result.missingInDrive,
      orphanedInDrive: result.orphanedInDrive,
      stalePending: result.stalePending,
    });
  }

  async getStorageSettings(): Promise<SafeStorageSettings> {
    const [thresholds, lastSync] = await Promise.all([
      this.getStorageThresholds(),
      this.getLastSync(),
    ]);
    return {
      warning: thresholds.warning,
      critical: thresholds.critical,
      updatedAt: thresholds.updatedAt,
      lastSync,
    };
  }

  // ---------------------------------------------------------------------------
  // User preferences
  // ---------------------------------------------------------------------------

  async getPreferences(userId: string): Promise<UserPreferences> {
    const preference = await this.prisma.userPreference.findUnique({
      where: { userId },
    });
    if (!preference) return { ...DEFAULT_USER_PREFERENCES };
    return {
      theme: preference.theme as UserPreferences['theme'],
      locale: preference.locale as UserPreferences['locale'],
      density: preference.density as UserPreferences['density'],
      inAppNotifications: preference.inAppNotifications,
      notifyDispositionReceived: preference.notifyDispositionReceived,
      notifyDispositionUpdated: preference.notifyDispositionUpdated,
      notifyDocumentShared: preference.notifyDocumentShared,
      notifySystemNotice: preference.notifySystemNotice,
      updatedAt: preference.updatedAt,
    };
  }

  async updatePreferences(
    user: AuthUser,
    dto: UpdatePreferencesDto,
  ): Promise<UserPreferences> {
    const current = await this.getPreferences(user.id);
    const data = Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    ) as Prisma.UserPreferenceUncheckedUpdateInput;
    const create = {
      userId: user.id,
      theme: current.theme,
      locale: current.locale,
      density: current.density,
      inAppNotifications: current.inAppNotifications,
      notifyDispositionReceived: current.notifyDispositionReceived,
      notifyDispositionUpdated: current.notifyDispositionUpdated,
      notifyDocumentShared: current.notifyDocumentShared,
      notifySystemNotice: current.notifySystemNotice,
      ...data,
    } as Prisma.UserPreferenceUncheckedCreateInput;
    const preference = await this.prisma.userPreference.upsert({
      where: { userId: user.id },
      update: data,
      create,
    });
    await this.audit.record({
      actorId: user.id,
      action: 'USER_PREFERENCES_UPDATED',
      entityType: 'UserPreference',
      entityId: user.id,
      metadata: { fields: Object.keys(dto) },
    });
    return {
      theme: preference.theme as UserPreferences['theme'],
      locale: preference.locale as UserPreferences['locale'],
      density: preference.density as UserPreferences['density'],
      inAppNotifications: preference.inAppNotifications,
      notifyDispositionReceived: preference.notifyDispositionReceived,
      notifyDispositionUpdated: preference.notifyDispositionUpdated,
      notifyDocumentShared: preference.notifyDocumentShared,
      notifySystemNotice: preference.notifySystemNotice,
      updatedAt: preference.updatedAt,
    };
  }
}
