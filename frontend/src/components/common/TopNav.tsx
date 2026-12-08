import React, { useState, useRef, useEffect } from 'react';
import { User as UserIcon, Bell, Moon, LogOut, KeyRound, ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/utils';

export interface TopNavItem {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
}

export interface TopNavSectionProps {
  children: React.ReactNode;
}

export interface TopNavUser {
  username: string;
  role: string;
}

export interface TopNavUserMenuProps {
  user?: TopNavUser | null;
  onLogout?: () => void;
  loggingOut?: boolean;
}

export const TopNavSection: React.FC<TopNavSectionProps> = ({
  children,
}) => {
  return <div className="flex items-center gap-4">{children}</div>;
};

export const TopNavUserMenu: React.FC<TopNavUserMenuProps> = ({
  user,
  onLogout,
  loggingOut = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  if (!user) {
    return (
      <Link
        to="/login"
        className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors"
      >
        Masuk
      </Link>
    );
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-2 rounded-full p-1.5 hover:bg-slate-100 transition-colors"
        aria-label="User menu"
        aria-expanded={open}
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <UserIcon className="h-5 w-5" />
        </span>
        <span className="hidden sm:block text-left">
          <span className="block text-sm font-medium text-slate-800 leading-tight">
            {user.username}
          </span>
          <span className="block text-xs text-slate-500 leading-tight">{user.role}</span>
        </span>
        <ChevronDown className={cn('h-4 w-4 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-56 rounded-md bg-white p-1 border border-slate-200 shadow-md z-20">
          <div className="px-3 py-2 border-b border-slate-100">
            <p className="text-sm font-medium text-slate-900 truncate">{user.username}</p>
            <p className="text-xs text-slate-500">{user.role === 'ADMIN' ? 'Administrator' : 'Pengguna'}</p>
          </div>
          <Link
            to="/change-password"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded"
          >
            <KeyRound className="h-4 w-4 text-slate-400" />
            Ubah Password
          </Link>
          <Link
            to="/pengaturan"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded"
          >
            <Bell className="h-4 w-4 text-slate-400" />
            Pengaturan
          </Link>
          <button
            onClick={() => {
              setOpen(false);
              onLogout?.();
            }}
            disabled={loggingOut}
            className="flex items-center gap-2 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" />
            {loggingOut ? 'Keluar...' : 'Logout'}
          </button>
        </div>
      )}
    </div>
  );
};

export const TopNavActions: React.FC = () => {
  return (
    <div className="flex items-center gap-3">
      {/* Theme toggle button - handled in MainLayout, but exposed here for standalone use */}
      <button
        className="rounded-md p-1.5 hover:bg-slate-100 transition-colors"
        aria-label="Toggle theme"
      >
        <Moon className="h-4 w-4" />
      </button>

      {/* Notification placeholder */}
      <button
        className="relative rounded-md p-1.5 hover:bg-slate-100 transition-colors"
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4 text-slate-400" />
        <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-champagneGold" />
      </button>

      {/* Logout */}
      <button className="text-sm text-slate-500 hover:text-slate-700">
        Logout
      </button>
    </div>
  );
};