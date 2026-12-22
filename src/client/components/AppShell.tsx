import {
  FileCheck2Icon,
  FileTextIcon,
  InboxIcon,
  LayoutTemplateIcon,
  LogOutIcon,
  MenuIcon,
  SettingsIcon,
  ShieldCheckIcon,
  XIcon,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { UserDto } from '../../shared/types';
import { api } from '../lib/api';
import { BrandMark } from './BrandMark';

type AppShellProps = {
  user: UserDto;
  onLogout: () => Promise<void>;
  children: ReactNode;
};

export function AppShell({ user, onLogout, children }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [outboxCount, setOutboxCount] = useState(0);

  useEffect(() => {
    api.outbox
      .list()
      .then((res) => setOutboxCount(res.emails.length))
      .catch(() => {});
  }, [location.pathname]);

  const navItems = [
    { to: '/', label: 'Documents', icon: FileTextIcon, exact: true },
    { to: '/templates', label: 'Templates', icon: LayoutTemplateIcon },
    { to: '/outbox', label: 'Outbox', icon: InboxIcon, badge: outboxCount },
    { to: '/verify', label: 'Verify PDF', icon: ShieldCheckIcon },
    { to: '/settings', label: 'Settings', icon: SettingsIcon },
  ];

  const isActive = (to: string, exact?: boolean) =>
    exact ? location.pathname === to : location.pathname.startsWith(to);

  const handleLogout = async () => {
    await onLogout();
    navigate('/auth');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-8">
            <Link to="/" className="focus:outline-none">
              <BrandMark />
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => {
                const active = isActive(item.to, item.exact);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="ml-0.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="hidden md:flex items-center gap-3">
            <div className="flex items-center gap-2.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5">
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">
                {user.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="text-left leading-tight">
                <div className="text-xs font-semibold text-slate-800">{user.name}</div>
                <div className="text-[11px] text-slate-500">{user.email}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <LogOutIcon className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>

          <button
            type="button"
            className="md:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <XIcon className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {navItems.map((item) => {
              const active = isActive(item.to, item.exact);
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium ${
                    active ? 'bg-emerald-50 text-emerald-700' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
            <div className="pt-2 mt-2 border-t border-slate-100 flex items-center justify-between">
              <div className="text-xs text-slate-600">
                Signed in as <span className="font-semibold text-slate-900">{user.email}</span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="text-xs font-medium text-rose-600 hover:text-rose-700"
              >
                Sign out
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200/80 bg-white py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6 text-xs text-slate-500">
          <div className="inline-flex items-center gap-1.5">
            <FileCheck2Icon className="h-3.5 w-3.5 text-emerald-600" />
            <span>Documinto — Zero-config self-hosted document signing</span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/verify" className="hover:text-slate-900">
              Verify a Signed PDF
            </Link>
            <Link to="/settings" className="hover:text-slate-900">
              Signing Certificate
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
