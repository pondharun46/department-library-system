import { useState } from 'react';
import { Bell, Menu, Search, LogOut, ChevronDown } from 'lucide-react';
import { navItemMap } from '@/lib/navigation';
import { cn } from '@/utils';
import type { Profile, ViewId } from '@/types';

interface TopBarProps {
  activeView: ViewId;
  onOpenMobileNav: () => void;
  onLogout: () => void;
  profile: Profile;
  roleLabel: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function TopBar({ activeView, onOpenMobileNav, onLogout, profile, roleLabel }: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const current = navItemMap[activeView];
  const initials = getInitials(profile.full_name);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-gray-200 bg-white/90 px-4 backdrop-blur md:px-6">
      <button
        type="button"
        onClick={onOpenMobileNav}
        className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 lg:hidden"
        aria-label="Open navigation menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      <h1 className="font-serif text-lg font-semibold text-primary-900">{current.label}</h1>

      {/* Search */}
      <div className="ml-auto hidden sm:block">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            placeholder="Search books, members…"
            className="w-56 rounded-lg border border-gray-300 bg-gray-50 py-2 pl-9 pr-3 text-sm text-primary-900 placeholder:text-gray-400 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 lg:w-72"
          />
        </div>
      </div>

      {/* Notifications */}
      <button
        type="button"
        className="relative rounded-lg p-2 text-gray-500 hover:bg-gray-100"
        aria-label="Notifications"
      >
        <Bell className="h-5 w-5" />
        <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-error-500 ring-2 ring-white" />
      </button>

      {/* Profile */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className="flex items-center gap-2 rounded-lg p-1 pr-2 hover:bg-gray-100"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-700 text-sm font-semibold text-white">
            {initials}
          </span>
          <span className="hidden text-left md:block">
            <span className="block text-sm font-medium leading-tight text-primary-900">{profile.full_name}</span>
            <span className="block text-xs leading-tight text-gray-400">{roleLabel}</span>
          </span>
          <ChevronDown className="hidden h-4 w-4 text-gray-400 md:block" />
        </button>

        {menuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} aria-hidden="true" />
            <div
              role="menu"
              className={cn(
                'absolute right-0 top-full z-20 mt-2 w-56 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-card-hover'
              )}
            >
              <div className="border-b border-gray-100 px-4 py-3">
                <p className="text-sm font-medium text-primary-900">{profile.full_name}</p>
                <p className="text-xs text-gray-400">{profile.email}</p>
                <p className="mt-1 text-xs font-medium text-primary-600">{roleLabel}</p>
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onLogout();
                }}
                className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-gray-600 hover:bg-gray-50 hover:text-error-600"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
