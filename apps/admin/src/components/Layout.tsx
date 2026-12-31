import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Globe,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Package,
  Rocket,
  ScrollText,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';

const navItems = [
  { to: '/admin/dashboard', label: 'Tổng quan', icon: LayoutDashboard, adminOnly: false },
  { to: '/admin/softwares', label: 'Phần mềm', icon: Package, adminOnly: false },
  { to: '/admin/bundles', label: 'Gói cài đặt', icon: Layers, adminOnly: false },
  { to: '/admin/releases', label: 'Phát hành Tool', icon: Rocket, adminOnly: false },
  { to: '/admin/logs', label: 'Nhật ký cài đặt', icon: ScrollText, adminOnly: false },
  { to: '/admin/feedback', label: 'Góp ý người dùng', icon: MessageSquareText, adminOnly: false },
  { to: '/admin/website', label: 'Cấu hình Website', icon: Globe, adminOnly: true },
  { to: '/admin/users', label: 'Người dùng', icon: Users, adminOnly: true },
];

export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleNavItems = navItems.filter((item) => !item.adminOnly || user?.role === 'admin');
  const activeItem = visibleNavItems.find((item) => location.pathname.startsWith(item.to));

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Lock body scroll and close on Escape when mobile drawer is open
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const sidebarContent = (
    <>
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <img
            src="/qa-logo.png"
            alt="QA"
            draggable={false}
            className="h-7 w-auto shrink-0 select-none object-contain"
          />
          <div>
            <div className="bg-gradient-to-r from-[#4dd4e0] via-[#7c8ce8] to-[#d284be] bg-clip-text text-sm font-bold leading-tight text-transparent">
              AIO Tool
            </div>
            <div className="text-xs text-slate-400">Admin Console</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 lg:hidden"
          aria-label="Đóng menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {visibleNavItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors lg:py-2 ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-slate-800 p-3">
        <div className="mb-2 px-3">
          <div className="truncate text-sm font-medium text-white">{user?.username}</div>
          <div className="text-xs uppercase tracking-wide text-slate-400">{user?.role}</div>
        </div>
        <a
          href="/"
          className="mb-1 flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-slate-300 transition-colors hover:bg-slate-800 hover:text-white lg:py-2"
        >
          <span>← Trang chủ giới thiệu</span>
        </a>
        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-slate-300 transition-colors hover:bg-slate-800 hover:text-white lg:py-2"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          Đăng xuất
        </button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:flex-row">
      {/* Mobile Top Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-800 bg-slate-900 px-3 text-white lg:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg p-2 text-slate-200 hover:bg-slate-800 active:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label="Mở menu điều hướng"
          >
            <Menu className="h-5 w-5" />
          </button>
          <img
            src="/qa-logo.png"
            alt="QA"
            draggable={false}
            className="h-6 w-auto shrink-0 select-none object-contain"
          />
          <span className="truncate text-sm font-semibold text-white">
            {activeItem?.label ?? 'AIO Tool Admin'}
          </span>
        </div>

        <span className="max-w-[110px] truncate rounded-full bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200">
          {user?.username}
        </span>
      </header>

      {/* Mobile Slide-in Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
        >
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="animate-backdrop-in fixed inset-0 bg-slate-900/55 backdrop-blur-[1px]"
          />
          <aside className="animate-drawer-left-in relative flex h-full w-64 max-w-[82vw] flex-col bg-slate-900 text-slate-100 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-slate-900 text-slate-100 lg:sticky lg:top-0 lg:flex lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Main Content */}
      <main className="min-w-0 flex-1 overflow-x-hidden">
        <div className="w-full px-3.5 py-4 sm:px-6 sm:py-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
