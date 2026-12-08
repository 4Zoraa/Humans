import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AuthSessionResponse, SafeUser, UserRole } from '@/types';
import {
  apiFetch,
  refreshSession,
  setAccessToken,
  setSessionInvalidatedHandler,
} from '@/services/http';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface LoginInput {
  username: string;
  password: string;
  rememberMe?: boolean;
}

interface AuthContextValue {
  status: AuthStatus;
  user: SafeUser | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: { username: string; password: string; confirmPassword: string }) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  changePassword: (input: {
    currentPassword: string;
    newPassword: string;
    confirmNewPassword: string;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<SafeUser | null>(null);

  useEffect(() => {
    setSessionInvalidatedHandler(() => {
      setAccessToken(null);
      setUser(null);
      setStatus('anonymous');
    });

    let cancelled = false;
    (async () => {
      const session = await refreshSession();
      if (cancelled) return;
      if (session) {
        setUser(session.user);
        setStatus('authenticated');
      } else {
        setUser(null);
        setStatus('anonymous');
      }
    })();

    return () => {
      cancelled = true;
      setSessionInvalidatedHandler(null);
    };
  }, []);

  const applySession = useCallback((session: AuthSessionResponse) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
    setStatus('authenticated');
  }, []);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setStatus('anonymous');
  }, []);

  const login = useCallback(
    async (input: LoginInput) => {
      const session = await apiFetch<AuthSessionResponse>('/auth/login', {
        method: 'POST',
        body: {
          username: input.username,
          password: input.password,
          rememberMe: input.rememberMe === true,
        },
        auth: false,
      });
      applySession(session);
    },
    [applySession],
  );

  const register = useCallback(
    async (input: { username: string; password: string; confirmPassword: string }) => {
      await apiFetch<SafeUser>('/auth/register', {
        method: 'POST',
        body: input,
        auth: false,
      });
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // Session may already be invalid server-side; local state is cleared regardless.
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const logoutAll = useCallback(async () => {
    try {
      await apiFetch('/auth/logout-all', { method: 'POST' });
    } catch {
      // See logout(): local state is authoritative for the UI.
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const changePassword = useCallback(
    async (input: {
      currentPassword: string;
      newPassword: string;
      confirmNewPassword: string;
    }) => {
      await apiFetch('/auth/change-password', { method: 'POST', body: input });
    },
    [],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      isAuthenticated: status === 'authenticated',
      isAdmin: user?.role === ('ADMIN' as UserRole),
      login,
      register,
      logout,
      logoutAll,
      changePassword,
    }),
    [status, user, login, register, logout, logoutAll, changePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
