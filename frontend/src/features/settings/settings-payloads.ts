import {
  ThemeValue,
  UpdateAppSettingsInput,
  UpdatePreferencesInput,
} from '@/types';

export interface PreferenceFormValues {
  theme: ThemeValue;
  inAppNotifications: boolean;
  notifyDispositionReceived: boolean;
  notifyDispositionUpdated: boolean;
  notifyDocumentShared: boolean;
  notifySystemNotice: boolean;
}

/**
 * Only fields that actually affect the application are sent. Stored values for
 * locale/density are intentionally preserved by omission (partial update).
 */
export function buildPreferenceUpdate(
  values: PreferenceFormValues,
): UpdatePreferencesInput {
  return {
    theme: values.theme,
    inAppNotifications: values.inAppNotifications,
    notifyDispositionReceived: values.notifyDispositionReceived,
    notifyDispositionUpdated: values.notifyDispositionUpdated,
    notifyDocumentShared: values.notifyDocumentShared,
    notifySystemNotice: values.notifySystemNotice,
  };
}

export interface BrandingFormValues {
  appName: string;
  logoUrl: string | null;
}

/** Only branding fields consumed by the UI are editable/sent. */
export function buildBrandingUpdate(
  values: BrandingFormValues,
): UpdateAppSettingsInput {
  const logoUrl = values.logoUrl?.trim();
  return {
    appName: values.appName.trim(),
    logoUrl: logoUrl ? logoUrl : null,
  };
}
