import { NotificationType } from '@prisma/client';
import {
  AppSettings,
  DEFAULT_APP_SETTINGS,
  DEFAULT_STORAGE_THRESHOLDS,
  DEFAULT_USER_PREFERENCES,
  StorageThresholds,
  UserPreferences,
} from './settings.constants';

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function mergeAppSettings(
  stored: unknown,
  updatedAt: Date | null = null,
): AppSettings {
  const value = asRecord(stored);
  return {
    appName: stringOr(value.appName, DEFAULT_APP_SETTINGS.appName),
    tagline: stringOr(value.tagline, DEFAULT_APP_SETTINGS.tagline),
    description:
      typeof value.description === 'string'
        ? value.description
        : DEFAULT_APP_SETTINGS.description,
    logoUrl: nullableString(value.logoUrl),
    primaryColor: stringOr(
      value.primaryColor,
      DEFAULT_APP_SETTINGS.primaryColor,
    ),
    supportEmail: nullableString(value.supportEmail),
    supportPhone: nullableString(value.supportPhone),
    websiteUrl: nullableString(value.websiteUrl),
    updatedAt,
  };
}

export function mergeStorageThresholds(
  stored: unknown,
  updatedAt: Date | null = null,
): StorageThresholds {
  const value = asRecord(stored);
  const warning =
    typeof value.warning === 'number'
      ? value.warning
      : DEFAULT_STORAGE_THRESHOLDS.warning;
  const critical =
    typeof value.critical === 'number'
      ? value.critical
      : DEFAULT_STORAGE_THRESHOLDS.critical;
  return { warning, critical, updatedAt };
}

export function mergeUserPreferences(
  stored: unknown,
  updatedAt: Date | null = null,
): UserPreferences {
  const value = asRecord(stored);
  return {
    theme: (value.theme as UserPreferences['theme']) ?? DEFAULT_USER_PREFERENCES.theme,
    locale:
      (value.locale as UserPreferences['locale']) ??
      DEFAULT_USER_PREFERENCES.locale,
    density:
      (value.density as UserPreferences['density']) ??
      DEFAULT_USER_PREFERENCES.density,
    inAppNotifications:
      typeof value.inAppNotifications === 'boolean'
        ? value.inAppNotifications
        : DEFAULT_USER_PREFERENCES.inAppNotifications,
    notifyDispositionReceived:
      typeof value.notifyDispositionReceived === 'boolean'
        ? value.notifyDispositionReceived
        : DEFAULT_USER_PREFERENCES.notifyDispositionReceived,
    notifyDispositionUpdated:
      typeof value.notifyDispositionUpdated === 'boolean'
        ? value.notifyDispositionUpdated
        : DEFAULT_USER_PREFERENCES.notifyDispositionUpdated,
    notifyDocumentShared:
      typeof value.notifyDocumentShared === 'boolean'
        ? value.notifyDocumentShared
        : DEFAULT_USER_PREFERENCES.notifyDocumentShared,
    notifySystemNotice:
      typeof value.notifySystemNotice === 'boolean'
        ? value.notifySystemNotice
        : DEFAULT_USER_PREFERENCES.notifySystemNotice,
    updatedAt,
  };
}

export function isNotificationEnabled(
  type: NotificationType,
  preferences: UserPreferences,
): boolean {
  if (type === NotificationType.ACCOUNT_NOTICE) return true;
  if (!preferences.inAppNotifications) return false;
  switch (type) {
    case NotificationType.DISPOSITION_RECEIVED:
      return preferences.notifyDispositionReceived;
    case NotificationType.DISPOSITION_UPDATED:
      return preferences.notifyDispositionUpdated;
    case NotificationType.DOCUMENT_SHARED:
      return preferences.notifyDocumentShared;
    case NotificationType.SYSTEM_NOTICE:
      return preferences.notifySystemNotice;
    default:
      return true;
  }
}
