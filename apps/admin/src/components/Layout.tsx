import { NavLink, Outlet } from 'react-router-dom';
import { Layers, LayoutDashboard, LogOut, Package, Rocket, ScrollText } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';

const navItems = [
  { to: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/softwares', label: 'Phần mềm', icon: Package },
  { to: '/bundles', label: 'Gói cài đặt', icon: Layers },
  { to: '/releases', label: 'Phát hành Tool', icon: Rocket },
  { to: '/logs', label: 'Nhật ký cài đặt', icon: ScrollText },
];

export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-slate-900 text-slate-100">
        <div className="flex items-center gap-2.5 border-b border-slate-800 px-5 py-4">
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

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-800 p-3">
          <div className="mb-2 px-3">
            <div className="text-sm font-medium text-white">{user?.username}</div>
            <div className="text-xs uppercase tracking-wide text-slate-400">{user?.role}</div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Đăng xuất
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-x-hidden">
        <div className="w-full px-6 py-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
