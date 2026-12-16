import React from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '@/utils';
import { useAuth } from '@/features/auth';

export interface SidebarNavItemProps {
  item: {
    key: string;
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    roles: readonly string[];
  };
  isActive: boolean;
  collapsed?: boolean;
}

export const SidebarNavItem: React.FC<SidebarNavItemProps> = ({
  item,
  isActive,
  collapsed = false,
}) => {
  const { user } = useAuth();

  const hasRoleAccess = () => {
    const role = user?.role ?? null;
    if (!role) return !item.roles.includes('ADMIN');
    return item.roles.includes(role);
  };

  return (
    <NavLink
      to={item.href}
      title={collapsed ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      className={cn(
        'flex items-center rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
        {
          'text-slate-700 bg-slate-50': isActive && hasRoleAccess(),
          'text-slate-600 hover:text-slate-800 hover:bg-slate-100': !isActive && hasRoleAccess(),
          'text-slate-400': !hasRoleAccess(),
          'opacity-50 cursor-not-allowed': !hasRoleAccess(),
        }
      )}
    >
      <item.icon className="h-4 w-4 flex-shrink-0" />
      {!collapsed && (
        <span className="ml-2 flex-1 whitespace-nowrap">
          {item.label}
        </span>
      )}
    </NavLink>
  );
};

export interface SidebarNavSectionProps {
  title: string;
  children: React.ReactNode;
  collapsed?: boolean;
}

export const SidebarNavSection: React.FC<SidebarNavSectionProps> = ({
  title,
  children,
  collapsed = false,
}) => {
  return (
    <div className="mb-2">
      {!collapsed && (
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">
          {title}
        </p>
      )}
      <div className="space-y-1">
        {children}
      </div>
    </div>
  );
};