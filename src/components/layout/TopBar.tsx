import {
  useState,
} from 'react';

import {
  Menu,
  LogOut,
  ChevronDown,
  ShieldCheck,
  Bell,
} from 'lucide-react';

import { navItemMap } from '@/lib/navigation';
import { canAccessView } from '@/lib/permissions';
import { cn } from '@/utils';

import type {
  Profile,
  ViewId,
} from '@/types';

interface TopBarProps {
  activeView: ViewId;
  onOpenMobileNav: () => void;
  onLogout: () => void;
  onNavigate: (view: ViewId) => void;
  profile: Profile;
  roleLabel: string;
  unreadNotificationCount?: number;
}

function getInitials(
  name: string,
): string {
  const trimmed = name.trim();

  if (!trimmed) {
    return 'U';
  }

  const parts = trimmed.split(/\s+/);

  if (parts.length >= 2) {
    return (
      parts[0][0] +
      parts[parts.length - 1][0]
    ).toUpperCase();
  }

  return trimmed
    .slice(0, 2)
    .toUpperCase();
}

export function TopBar({
  activeView,
  onOpenMobileNav,
  onNavigate,
  onLogout,
  profile,
  roleLabel,
  unreadNotificationCount = 0,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] =
    useState(false);

  const current =
    navItemMap[activeView];

  const initials = getInitials(
    profile.full_name,
  );

  const isAdministrator =
    profile.role === 'admin';

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-surface-card/95 px-4 backdrop-blur sm:px-6 lg:px-8">
      {/* Mobile navigation */}
      <button
        type="button"
        onClick={onOpenMobileNav}
        className="transition-press inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-workspace hover:text-brand-primary lg:hidden"
        aria-label="Open navigation menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Current page */}
      <div className="flex min-w-0 items-center gap-3">
        <h1 className="truncate font-sans text-lg font-semibold tracking-tight text-ink-primary">
          {current.label}
        </h1>
        <span className="hidden rounded-full border border-line bg-surface-ivory px-2.5 py-0.5 text-xs font-medium text-ink-secondary sm:inline-flex">
          {roleLabel}
        </span>
      </div>

      {/* Notifications */}
      {canAccessView(profile.role, 'notifications') && (
        <button
          type="button"
          onClick={() => onNavigate('notifications')}
          className="transition-press relative ml-auto inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-workspace hover:text-brand-primary"
          aria-label={
            unreadNotificationCount > 0
              ? `Notifications, ${unreadNotificationCount} unread`
              : 'Notifications'
          }
        >
          <Bell className="h-5 w-5" />
          {unreadNotificationCount > 0 && (
            <span className="tabular-data absolute right-1 top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-surface-bone px-1 text-[11px] font-semibold text-brand-primary ring-1 ring-line-strong">
              {unreadNotificationCount > 99
                ? '99+'
                : unreadNotificationCount}
            </span>
          )}
        </button>
      )}

      {/* Profile menu */}
      <div className={`relative ${canAccessView(profile.role, 'notifications') ? '' : 'ml-auto'}`}>
        <button
          type="button"
          onClick={() =>
            setMenuOpen(
              (value) => !value,
            )
          }
          className="transition-press flex min-h-[44px] items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-surface-workspace"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label="Open account menu"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-primary text-xs font-semibold text-sidebar-text">
            {initials}
          </span>

          <span className="hidden text-left md:block">
            <span className="block text-sm font-medium leading-tight text-ink-primary">
              {profile.full_name}
            </span>

            <span className="block text-xs leading-tight text-ink-secondary">
              {roleLabel}
            </span>
          </span>

          <ChevronDown
            className={cn(
              'hidden h-4 w-4 text-ink-secondary transition-transform duration-150 ease-ui md:block',
              menuOpen &&
                'rotate-180',
            )}
          />
        </button>

        {menuOpen && (
          <>
            <div
              className="fixed inset-0 z-10"
              onClick={() =>
                setMenuOpen(false)
              }
              aria-hidden="true"
            />

            <div
              role="menu"
              aria-label="Account menu"
              className="absolute right-0 top-full z-20 mt-2 w-64 overflow-hidden rounded-card border border-line bg-surface-elevated shadow-elevated"
            >
              {/* Account information */}
              <div className="border-b border-line px-4 py-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-primary text-xs font-semibold text-sidebar-text">
                    {initials}
                  </span>

                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink-primary">
                      {profile.full_name}
                    </p>

                    <p className="truncate text-xs text-ink-secondary">
                      {profile.email}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium',
                      isAdministrator
                        ? 'bg-status-available-bg text-status-available-text'
                        : 'border border-line bg-surface-card text-ink-secondary',
                    )}
                  >
                    {isAdministrator && (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}

                    {roleLabel}
                  </span>

                  <span
                    className={cn(
                      'text-xs font-semibold',
                      profile.is_active
                        ? 'text-status-available-text'
                        : 'text-status-reserved-text',
                    )}
                  >
                    {profile.is_active
                      ? 'Active'
                      : 'Inactive'}
                  </span>
                </div>
              </div>

              {/* Sign out */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onLogout();
                }}
                className="transition-surface flex min-h-[44px] w-full items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-ink-secondary hover:bg-surface-bone hover:text-ink-primary"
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
