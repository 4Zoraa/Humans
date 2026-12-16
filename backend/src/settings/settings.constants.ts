export const APP_BRANDING_KEY = 'app.branding';
export const STORAGE_THRESHOLDS_KEY = 'storage.thresholds';
export const STORAGE_LAST_SYNC_KEY = 'storage.last_sync';

export const THEME_VALUES = ['light', 'dark', 'system'] as const;
export const LOCALE_VALUES = ['id', 'en'] as const;
export const DENSITY_VALUES = ['comfortable', 'compact'] as const;

export type ThemeValue = (typeof THEME_VALUES)[number];
export type LocaleValue = (typeof LOCALE_VALUES)[number];
export type DensityValue = (typeof DENSITY_VALUES)[number];

export interface AppSettings {
  appName: string;
  tagline: string;
  description: string;
  logoUrl: string | null;
  primaryColor: string;
  supportEmail: string | null;
  supportPhone: string | null;
  websiteUrl: string | null;
  updatedAt: Date | null;
}

export interface StorageThresholds {
  warning: number;
  critical: number;
  updatedAt: Date | null;
}

export interface StorageLastSync {
  syncedAt: Date;
  compared: number;
  updated: number;
  missingInDrive: number;
  orphanedInDrive: number;
  stalePending: number;
}

export interface SafeStorageSettings {
  warning: number;
  critical: number;
  updatedAt: Date | null;
  lastSync: StorageLastSync | null;
}

export interface UserPreferences {
  theme: ThemeValue;
  locale: LocaleValue;
  density: DensityValue;
  inAppNotifications: boolean;
  notifyDispositionReceived: boolean;
  notifyDispositionUpdated: boolean;
  notifyDocumentShared: boolean;
  notifySystemNotice: boolean;
  updatedAt: Date | null;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  appName: 'Humans',
  tagline: 'Sistem Arsip Dokumen',
  description: '',
  logoUrl: null,
  primaryColor: '#059669',
  supportEmail: null,
  supportPhone: null,
  websiteUrl: null,
  updatedAt: null,
};

export const DEFAULT_STORAGE_THRESHOLDS: StorageThresholds = {
  warning: 80,
  critical: 95,
  updatedAt: null,
};

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'light',
  locale: 'id',
  density: 'comfortable',
  inAppNotifications: true,
  notifyDispositionReceived: true,
  notifyDispositionUpdated: true,
  notifyDocumentShared: true,
  notifySystemNotice: true,
  updatedAt: null,
};
