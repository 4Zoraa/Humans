import { NotificationType } from '@prisma/client';
import { DEFAULT_USER_PREFERENCES } from './settings.constants';
import {
  isNotificationEnabled,
  mergeAppSettings,
  mergeStorageThresholds,
  mergeUserPreferences,
} from './settings.util';

describe('settings utilities', () => {
  it('merges stored app branding over defaults', () => {
    const settings = mergeAppSettings(
      { appName: 'Arsip Kita', primaryColor: '#123456' },
      new Date('2026-01-01T00:00:00.000Z'),
    );
    expect(settings.appName).toBe('Arsip Kita');
    expect(settings.primaryColor).toBe('#123456');
    expect(settings.tagline).toBe('Sistem Arsip Dokumen');
    expect(settings.logoUrl).toBeNull();
  });

  it('merges stored thresholds over defaults', () => {
    expect(mergeStorageThresholds({ warning: 70, critical: 90 })).toMatchObject({
      warning: 70,
      critical: 90,
    });
    expect(mergeStorageThresholds(undefined)).toMatchObject({
      warning: 80,
      critical: 95,
    });
  });

  it('defaults all notifications to enabled', () => {
    const prefs = mergeUserPreferences(undefined);
    expect(prefs).toMatchObject(DEFAULT_USER_PREFERENCES);
  });

  it('enforces the notification master switch and per-type toggles', () => {
    const prefs = {
      ...DEFAULT_USER_PREFERENCES,
      inAppNotifications: false,
    };
    expect(
      isNotificationEnabled(NotificationType.DISPOSITION_RECEIVED, prefs),
    ).toBe(false);
    expect(isNotificationEnabled(NotificationType.ACCOUNT_NOTICE, prefs)).toBe(
      true,
    );

    prefs.inAppNotifications = true;
    prefs.notifyDocumentShared = false;
    expect(isNotificationEnabled(NotificationType.DOCUMENT_SHARED, prefs)).toBe(
      false,
    );
    expect(
      isNotificationEnabled(NotificationType.DISPOSITION_UPDATED, prefs),
    ).toBe(true);
  });
});
