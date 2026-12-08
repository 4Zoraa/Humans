import React, { useState, useEffect } from 'react';
import { cn } from '@/utils';
import { NavLink, useNavigate } from 'react-router-dom';
import { Home, Grid, FileText, Clock, Trash, BarChart2, Settings, Users, Globe, Menu, Moon, Sun, ChevronLeft, ChevronRight } from 'lucide-react';
import { SidebarNavItem, SidebarNavSection } from '@/components/common/Sidebar';
import { TopNavUserMenu } from '@/components/common/TopNav';
import { X } from 'lucide-react';
import { useAuth } from '@/features/auth';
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
    key: 'laporan-ekspor',
    label: 'Laporan & Ekspor',
    href: '/laporan-ekspor',
    icon: BarChart2,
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
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('dark');
    html.style.setProperty('--background', theme === 'light' ? '#F7F7F5' : '#20252D');
    html.style.setProperty('--foreground', theme === 'light' ? '#1F1F1F' : '#F7F7F5');
    localStorage.setItem('humans-theme', theme);
  }, [theme]);

  useEffect(() => {
    const savedTheme = localStorage.getItem('humans-theme') as 'light' | 'dark' | null;
    if (savedTheme) {
      setTheme(savedTheme);
    }
  }, []);

  const toggleSidebar = () => setSidebarCollapsed(!sidebarCollapsed);
  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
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

  const isMobile = window.innerWidth < 1024;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Navigation */}
      <header className="border-b border-border-subtle bg-white/90 backdrop-blur-sm shadow-sm sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-background/80">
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
            <span className="hidden sm:block text-2xl">H</span>
            <span className="italic text-sm tracking-wider">Humans</span>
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
            onClick={toggleTheme}
            className={cn(
              'rounded-md p-1.5 hover:bg-slate-100 transition-colors',
              {
                'text-champagneGold': theme === 'light',
                'text-slate-300': theme === 'dark',
              }
            )}
            aria-label="Toggle theme"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>

          {/* User avatar / menu */}
          <div className="relative">
            <TopNavUserMenu
              user={user ? { username: user.username, role: user.role } : null}
              onLogout={handleLogout}
              loggingOut={loggingOut}
            />

            {mobileMenuOpen && (
              <div className="absolute right-0 mt-2 w-48 rounded-md bg-white p-4 border border-slate-200 shadow-md z-10">
                <p className="text-sm font-medium text-slate-900 mb-3">
                  {user?.username ?? 'User'}
                </p>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate('/pengaturan');
                  }}
                  className="w-full text-left text-sm text-slate-500 hover:text-slate-700 pb-2 border-b border-slate-200"
                >
                  Settings
                </button>
                <button
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="w-full text-left text-sm text-slate-500 hover:text-slate-700 disabled:opacity-50"
                >
                  {loggingOut ? 'Logout...' : 'Logout'}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex">
        {/* Sidebar */}
        <aside
          className={cn(
            'w-64 flex shrink-0 border-r border-border-subtle bg-white/90 min-h-screen flex-col',
            {
              'collapse w-16': sidebarCollapsed,
              'lg:block': !isMobile,
            },
            'overflow-y-auto',
          )}
        >
          <div className="flex-1 px-4 py-3 pt-6">
            <NavLink
              to="/"
              className={cn(
                'flex items-center space-x-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 group-hover:bg-slate-100 transition-colors',
                {
                  'text-champagneGold font-medium bg-champagneGold/5': isActive('/'),
                }
              )}
            >
              <span className="hidden sm:block text-2xl">H</span>
              <span>Dashboard</span>
            </NavLink>

            <div className="mt-4 flex items-center justify-between">
              <h4 className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">
                Navigation
              </h4>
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
            <SidebarNavSection title="Utama">
              {NAV_ITEMS.map((item) => (
                <SidebarNavItem key={item.key} item={item} isActive={isActive(item.href)} />
              ))}
            </SidebarNavSection>

            {user?.role === 'ADMIN' && (
              <SidebarNavSection title="Admin">
                {ADMIN_NAV_ITEMS.map((item) => (
                  <SidebarNavItem key={item.key} item={item} isActive={isActive(item.href)} />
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
          <div className="mb-6">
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
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
          onClick={toggleMobileMenu}
        />
      )}

      {isMobile && (
        <div
          className="fixed left-0 inset-y-0 z-50 w-64 bg-white/90 transform transform-translate-x-0 sm:translate-x--[260px] transition-transform duration-300 ease-in-out"
          onClick={toggleMobileMenu}
        >
          <div className="px-4 py-3 pt-6 border-b border-border-subtle">
            <h3 className="text-lg font-semibold text-slate-900">Humans</h3>
            <button
              onClick={toggleMobileMenu}
              className="mt-2 rounded-md p-1 hover:bg-slate-100 absolute right-2"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <nav className="flex-1 pt-2">
            <SidebarNavSection title="Utama">
              {NAV_ITEMS.map((item) => (
                <SidebarNavItem key={item.key} item={item} isActive={isActive(item.href)} />
              ))}
            </SidebarNavSection>
            {user?.role === 'ADMIN' && (
              <SidebarNavSection title="Admin">
                {ADMIN_NAV_ITEMS.map((item) => (
                  <SidebarNavItem key={item.key} item={item} isActive={isActive(item.href)} />
                ))}
              </SidebarNavSection>
            )}
          </nav>
        </div>
      )}
    </div>
  );
}

function isActive(href: string): boolean {
  const path = window.location.pathname;
  if (href === '/') return path === '/';
  return path === href || path.startsWith(`${href}/`);
}