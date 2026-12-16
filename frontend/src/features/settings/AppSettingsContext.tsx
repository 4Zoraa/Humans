import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppSettings } from '@/types';
import { getAppSettings } from '@/services';

const FALLBACK: AppSettings = {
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

interface AppSettingsContextValue {
  settings: AppSettings;
  refresh: () => Promise<void>;
}

const AppSettingsContext = createContext<AppSettingsContextValue | null>(null);

export const AppSettingsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [settings, setSettings] = useState<AppSettings>(FALLBACK);

  const refresh = useCallback(async () => {
    try {
      setSettings(await getAppSettings());
    } catch {
      // Keep fallback branding when the API is unreachable.
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    document.title = settings.appName;
  }, [settings.appName]);

  const value = useMemo(
    () => ({ settings, refresh }),
    [settings, refresh],
  );

  return (
    <AppSettingsContext.Provider value={value}>
      {children}
    </AppSettingsContext.Provider>
  );
};

export function useAppSettings(): AppSettingsContextValue {
  const ctx = useContext(AppSettingsContext);
  if (!ctx) {
    throw new Error('useAppSettings must be used within an AppSettingsProvider');
  }
  return ctx;
}
