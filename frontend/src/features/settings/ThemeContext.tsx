import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from '@/features/auth';
import { getUserPreferences, updateUserPreferences } from '@/services';
import {
  DensityValue,
  LocaleValue,
  ThemeValue,
  UpdatePreferencesInput,
  UserPreferences,
} from '@/types';
import {
  createPreferenceSaveQueue,
  PreferenceSaveQueue,
} from './preference-save-queue';

const DEFAULT_PREFERENCES: UserPreferences = {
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

interface ThemeContextValue {
  theme: ThemeValue;
  effectiveTheme: 'light' | 'dark';
  preferences: UserPreferences;
  setTheme: (theme: ThemeValue) => Promise<void>;
  toggleTheme: () => Promise<void>;
  savePreferences: (input: UpdatePreferencesInput) => Promise<UserPreferences>;
  reloadPreferences: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function initialTheme(): ThemeValue {
  const saved = localStorage.getItem('humans-theme');
  if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  return 'light';
}

function resolveEffective(theme: ThemeValue): 'light' | 'dark' {
  if (theme === 'dark') return 'dark';
  if (theme === 'system') {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }
  return 'light';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user } = useAuth();
  const [preferences, setPreferences] =
    useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [theme, setThemeState] = useState<ThemeValue>(initialTheme);
  const loadedForUser = useRef<string | null>(null);
  const queueRef = useRef<PreferenceSaveQueue<UserPreferences> | null>(null);
  if (!queueRef.current) {
    queueRef.current = createPreferenceSaveQueue<UserPreferences>({
      initial: DEFAULT_PREFERENCES,
      save: (input) => updateUserPreferences(input),
      onState: (state) => {
        setPreferences(state);
        setThemeState(state.theme);
      },
    });
  }

  useEffect(() => {
    if (!user) {
      loadedForUser.current = null;
      return;
    }
    if (loadedForUser.current === user.id) return;
    loadedForUser.current = user.id;
    let cancelled = false;
    (async () => {
      try {
        const prefs = await getUserPreferences();
        if (cancelled) return;
        queueRef.current?.setConfirmed(prefs);
        setPreferences(prefs);
        setThemeState(prefs.theme);
      } catch {
        // Keep local defaults when preferences cannot be loaded.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const effectiveTheme = useMemo(() => resolveEffective(theme), [theme]);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('dark', effectiveTheme === 'dark');
    html.style.setProperty(
      '--background',
      effectiveTheme === 'light' ? '#F7F7F5' : '#20252D',
    );
    html.style.setProperty(
      '--foreground',
      effectiveTheme === 'light' ? '#1F1F1F' : '#F7F7F5',
    );
    localStorage.setItem('humans-theme', effectiveTheme);
  }, [effectiveTheme]);

  const savePreferences = useCallback(
    async (input: UpdatePreferencesInput): Promise<UserPreferences> => {
      const queue = queueRef.current as PreferenceSaveQueue<UserPreferences>;
      if (!user) {
        const local = { ...queue.getConfirmed(), ...input } as UserPreferences;
        queue.setConfirmed(local);
        setPreferences(local);
        if (input.theme) setThemeState(input.theme);
        return local;
      }
      return queue.save(input);
    },
    [user],
  );

  const setTheme = useCallback(
    async (next: ThemeValue) => {
      try {
        await savePreferences({ theme: next });
      } catch {
        // The save queue already rolled the theme back; the header toggle has
        // no dedicated error surface.
      }
    },
    [savePreferences],
  );

  const toggleTheme = useCallback(async () => {
    await setTheme(effectiveTheme === 'light' ? 'dark' : 'light');
  }, [effectiveTheme, setTheme]);

  const reloadPreferences = useCallback(async () => {
    if (!user) return;
    const prefs = await getUserPreferences();
    queueRef.current?.setConfirmed(prefs);
    setPreferences(prefs);
    setThemeState(prefs.theme);
  }, [user]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      effectiveTheme,
      preferences,
      setTheme,
      toggleTheme,
      savePreferences,
      reloadPreferences,
    }),
    [
      theme,
      effectiveTheme,
      preferences,
      setTheme,
      toggleTheme,
      savePreferences,
      reloadPreferences,
    ],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}

export type { DensityValue, LocaleValue };
