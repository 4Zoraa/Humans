import React, { useState, useEffect } from 'react';
import { cn } from '@/utils';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Home, Grid, FileText, Clock, Trash, BarChart2, Settings, Users, Globe, Menu, Moon, Sun, ChevronLeft, ChevronRight, Send, Upload } from 'lucide-react';
import { SidebarNavItem, SidebarNavSection } from '@/components/common/Sidebar';
import { TopNavUserMenu } from '@/components/common/TopNav';
import { NotificationBell } from '@/components/common/NotificationBell';
import { X } from 'lucide-react';
import { useAuth } from '@/features/auth';
import { useAppSettings, useTheme } from '@/features/settings';
import { formatApiError } from '@/services/http';

interface MainLayoutProps {
  children: React.ReactNode;
}

const NAV_ITEMS = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    href: '/',
    icon: Home,
    roles: ['ADMIN', 'USER'] as const,
  },
  {
    key: 'arsip-surat',
    label: 'Arsip Surat',
    href: '/arsip-surat',
    icon: Grid,
    roles: ['ADMIN', 'USER'] as const,
  },
  {
    key: 'buat-surat',
    label: 'Buat Surat',
    href: '/buat-surat',
    icon: FileText,
    roles: ['ADMIN', 'USER'] as const,
  },
  {
    key: 'template-surat',
    label: 'Template Surat',
    href: '/template-surat',
    icon: FileText,
    roles: ['ADMIN', 'USER'] as const,
  },
  {
    key: 'riwayat-dokumen',
    label: 'Riwayat Dokumen',
    href: '/riwayat-dokumen',
    icon: Clock,
    roles: ['ADMIN', 'USER'] as const,
  },
  {
    key: 'recycle-bin',
    label: 'Recycle Bin',
    href: '/recycle-bin',
    icon: Trash,
    roles: ['ADMIN', 'USER'] as const,
  },
  {
    key: 'laporan',
    label: 'Laporan',
    href: '/laporan',
    icon: BarChart2,
    roles: ['ADMIN', 'USER'] as const,
  },
  {
    key: 'impor-data',
    label: 'Impor Data',
    href: '/impor-data',
    icon: Upload,
    roles: ['ADMIN', 'USER'] as const,
  },
  {
    key: 'laporan-ekspor',
    label: 'Riwayat Job',
    href: '/laporan-ekspor',
    icon: Clock,
    roles: ['ADMIN', 'USER'] as const,
  },
  {
    key: 'disposisi',
    label: 'Disposisi',
    href: '/disposisi',
    icon: Send,
    roles: ['ADMIN', 'USER'] as const,
  },
  {
    key: 'pengaturan',
    label: 'Pengaturan',
    href: '/pengaturan',
    icon: Settings,
    roles: ['ADMIN', 'USER'] as const,
  },
] as const;

const ADMIN_NAV_ITEMS = [
  {
    key: 'manajemen-pengguna',
    label: 'Manajemen Pengguna',
    href: '/admin/manage-users',
    icon: Users,
    roles: ['ADMIN'] as const,
  },
  {
    key: 'pengaturan-website',
    label: 'Pengaturan Website',
    href: '/admin/settings',
    icon: Globe,
    roles: ['ADMIN'] as const,
  },
] as const;

export const MainLayout: React.FC<MainLayoutProps> = ({ children }) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { user, logout } = useAuth();
  const { effectiveTheme, toggleTheme } = useTheme();
  const { settings } = useAppSettings();
  const navigate = useNavigate();
  const location = useLocation();

  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 1024);
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isLinkActive = (href: string): boolean => {
    if (href === '/') return location.pathname === '/';
    return location.pathname === href || location.pathname.startsWith(`${href}/`);
  };

  const toggleSidebar = () => setSidebarCollapsed(!sidebarCollapsed);
  const toggleMobileMenu = () => setMobileMenuOpen(!mobileMenuOpen);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      // logout() clears local state even on failure; surface unexpected errors only.
      console.error(formatApiError(err));
    } finally {
      setLoggingOut(false);
      setMobileMenuOpen(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Navigation */}
      <header className="print:hidden border-b border-border-subtle bg-white/90 backdrop-blur-sm shadow-sm sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-background/80">
        <div className="flex items-center space-x-3">
          <NavLink
            to="/"
            className={cn(
              'flex items-center space-x-2',
              'group',
              {
                'text-champagneGold font-bold text-lg tracking-tight': !isMobile,
                'text-slate-900 font-bold text-lg tracking-tight': isMobile,
              }
            )}
          >
            {settings.logoUrl ? (
              <img src={settings.logoUrl} alt="" className="hidden h-8 w-8 rounded object-contain sm:block" />
            ) : (
              <span className="hidden sm:block text-2xl">{settings.appName.charAt(0) || 'H'}</span>
            )}
            <span className="italic text-sm tracking-wider">{settings.appName}</span>
          </NavLink>

          {/* Mobile sidebar toggle */}
          {isMobile && (
            <button
              onClick={toggleMobileMenu}
              className="p-2 rounded-md hover:bg-slate-100 transition-colors"
              aria-label="Toggle sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="flex items-center space-x-4">
          {/* Theme toggle */}
          <button
            onClick={() => void toggleTheme()}
            className={cn(
              'rounded-md p-1.5 hover:bg-slate-100 transition-colors',
              {
                'text-champagneGold': effectiveTheme === 'light',
                'text-slate-300': effectiveTheme === 'dark',
              }
            )}
            aria-label="Toggle theme"
          >
            {effectiveTheme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>

          {/* Notification bell (authenticated users only) */}
          {user && <NotificationBell />}

          {/* User avatar / menu */}
          <div className="relative">
            <TopNavUserMenu
              user={user ? { username: user.username, role: user.role } : null}
              onLogout={handleLogout}
              loggingOut={loggingOut}
            />

          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex">
        {/* Sidebar */}
        <aside
          className={cn(
            'print:hidden hidden lg:flex shrink-0 border-r border-border-subtle bg-white/90 min-h-screen flex-col overflow-y-auto',
            sidebarCollapsed ? 'w-16' : 'w-64',
          )}
        >
          <div className="flex-1 px-4 py-3 pt-6">
            <NavLink
              to="/"
              title={sidebarCollapsed ? 'Dashboard' : undefined}
              className={cn(
                'flex items-center space-x-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 group-hover:bg-slate-100 transition-colors',
                {
                  'text-champagneGold font-medium bg-champagneGold/5': isLinkActive('/'),
                }
              )}
            >
              <span className="hidden sm:block text-2xl">{settings.appName.charAt(0) || 'H'}</span>
              {!sidebarCollapsed && <span>Dashboard</span>}
            </NavLink>

            <div className="mt-4 flex items-center justify-between">
              {!sidebarCollapsed && (
                <h4 className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">
                  Navigation
                </h4>
              )}
              <button
                onClick={toggleSidebar}
                className="hidden lg:block p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <nav className="flex-1 pt-2">
            <SidebarNavSection title="Utama" collapsed={sidebarCollapsed}>
              {NAV_ITEMS.map((item) => (
                <SidebarNavItem key={item.key} item={item} isActive={isLinkActive(item.href)} collapsed={sidebarCollapsed} />
              ))}
            </SidebarNavSection>

            {user?.role === 'ADMIN' && (
              <SidebarNavSection title="Admin" collapsed={sidebarCollapsed}>
                {ADMIN_NAV_ITEMS.map((item) => (
                  <SidebarNavItem key={item.key} item={item} isActive={isLinkActive(item.href)} collapsed={sidebarCollapsed} />
                ))}
              </SidebarNavSection>
            )}
          </nav>
        </aside>

        {/* Main Content */}
        <main className={cn(
          'flex-1 overflow-auto px-4 py-6',
          {
            'pl-6 lg:pl-8': !isMobile && !sidebarCollapsed,
            'pr-4 md:pr-6': isMobile,
          }
        )}>
          {/* Breadcrumb/Page Header */}
          <div className="mb-6 print:hidden">
            <nav className="bg-white rounded-xl p-4 shadow-sm border border-border-subtle">
              <ol className="flex items-center space-x-1 bg-slate-50 rounded-lg p-2">
                <li>
                  <NavLink
                    to="/"
                    className={cn(
                      'flex-1 text-sm text-slate-500 hover:text-slate-700 transition-colors',
                      'group-hover:text-champagneGold'
                    )}
                  >
                    Dashboard
                  </NavLink>
                </li>
                <li className="text-slate-400 text-xs flex items-center gap-0.5">
                  <span>
                    {">"}
                  </span>
                </li>
                <li>
                  <span className="text-slate-400 text-xs">Page title</span>
                </li>
              </ol>
            </nav>
          </div>

          {children}
        </main>
      </div>

      {/* Mobile sidebar drawer */}
      {isMobile && mobileMenuOpen && (
        <>
          <div
            className="print:hidden fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div
            className="print:hidden fixed left-0 inset-y-0 z-50 w-64 overflow-y-auto bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative px-4 py-3 pt-6 border-b border-border-subtle">
              <h3 className="text-lg font-semibold text-slate-900">{settings.appName}</h3>
              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup navigasi"
                className="rounded-md p-1 hover:bg-slate-100 absolute right-2 top-3"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 pt-2 px-2">
              <SidebarNavSection title="Utama">
                {NAV_ITEMS.map((item) => (
                  <SidebarNavItem key={item.key} item={item} isActive={isLinkActive(item.href)} />
                ))}
              </SidebarNavSection>
              {user?.role === 'ADMIN' && (
                <SidebarNavSection title="Admin">
                  {ADMIN_NAV_ITEMS.map((item) => (
                    <SidebarNavItem key={item.key} item={item} isActive={isLinkActive(item.href)} />
                  ))}
                </SidebarNavSection>
              )}
            </nav>
          </div>
        </>
      )}
    </div>
  );
}