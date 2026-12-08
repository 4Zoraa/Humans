import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { LoadingIndicator } from '@/components/common/LoadingIndicator';
import { UserRole } from '@/types';
import { useAuth } from './AuthContext';

const FullPageLoading: React.FC = () => (
  <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-background text-foreground">
    <LoadingIndicator size="lg" />
    <p className="text-sm text-slate-500">Memuat sesi Anda...</p>
  </div>
);

export interface LocationWithFrom {
  pathname?: string;
  search?: string;
}

export function useFromPath(fallback = '/'): string {
  const location = useLocation();
  const state = location.state as { from?: LocationWithFrom } | null;
  return state?.from?.pathname ?? fallback;
}

export const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageLoading />;
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <>{children}</>;
};

export const RequireRole: React.FC<{ role: UserRole; children: React.ReactNode }> = ({
  role,
  children,
}) => {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageLoading />;
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (user?.role !== role) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};
