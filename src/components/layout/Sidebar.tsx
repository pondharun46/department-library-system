import { useState } from 'react';
import { Pin } from 'lucide-react';

import { Logo } from '@/components/Logo';
import { cn } from '@/utils';
import { canAccessView } from '@/lib/permissions';
import type {
  NavItem,
  RoleId,
  ViewId,
} from '@/types';

interface SidebarProps {
  activeView: ViewId;
  onNavigate: (view: ViewId) => void;
  navItems: NavItem[];
  role?: RoleId;
  className?: string;
  unreadNotificationCount?: number;
  /**
   * Desktop only: when true the sidebar starts as the slim icon rail and
   * expands on hover. Ignored by the mobile drawer.
   */
  desktop?: boolean;
  /** Desktop only: rail collapsed state. */
  collapsed?: boolean;
  /** Desktop only: pinned open (persisted by the parent in localStorage). */
  pinned?: boolean;
  /** Desktop only: called when the pin/unpin toggle is clicked. */
  onTogglePinned?: () => void;
}

const COLLAPSED_WIDTH = 'w-[72px]';
const EXPANDED_WIDTH = 'w-[260px]';

export function Sidebar({
  activeView,
  onNavigate,
  navItems,
  role,
  className,
  unreadNotificationCount = 0,
  desktop = false,
  collapsed = false,
  pinned = false,
  onTogglePinned,
}: SidebarProps) {
  const visibleNavItems = role
    ? navItems.filter((item) =>
        canAccessView(role, item.id),
      )
    : navItems;

  const [hovered, setHovered] = useState(false);

  // Slim rail on desktop: collapsed by default, expands on hover unless pinned.
  const rail = desktop && collapsed && !hovered && !pinned;

  function handleNavigate(view: ViewId) {
    if (
      role &&
      !canAccessView(role, view)
    ) {
      return;
    }

    onNavigate(view);
  }

  function handleTogglePinned() {
    onTogglePinned?.();
  }

  const width = rail ? COLLAPSED_WIDTH : EXPANDED_WIDTH;

  return (
    <aside
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        'flex h-full flex-col border-r border-brand-hover bg-sidebar-bg text-sidebar-text overflow-hidden',
        'transition-[width] duration-200 ease-out',
        width,
        className,
      )}
    >
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <div className={cn('shrink-0 overflow-hidden', rail ? 'w-[44px]' : 'w-auto')}>
          <Logo className="[&_p:first-child]:text-sidebar-text [&_p:last-child]:text-sidebar-muted" />
        </div>

        {desktop && (
          <button
            type="button"
            onClick={handleTogglePinned}
            aria-label={pinned ? 'Unpin sidebar' : 'Pin sidebar'}
            title={pinned ? 'Unpin sidebar' : 'Pin sidebar'}
            className={cn(
              'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg shrink-0 text-sidebar-muted transition-press',
              'hover:bg-sidebar-active hover:text-sidebar-text',
              'focus-visible:ring-2 focus-visible:ring-surface-bone focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar-bg',
            )}
          >
            <Pin className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav
        className="scrollbar-thin flex-1 overflow-y-auto px-3 py-4"
        aria-label="Primary"
      >
        <ul className="space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.id === activeView;

            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() =>
                    handleNavigate(item.id)
                  }
                  aria-current={
                    active
                      ? 'page'
                      : undefined
                  }
                  className={cn(
                    'group relative flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-press focus-visible:ring-2 focus-visible:ring-surface-bone focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar-bg',
                    active
                      ? 'bg-brand-forest font-semibold text-sidebar-text shadow-[inset_3px_0_0_#A5B5A0]'
                      : 'text-sidebar-muted hover:bg-sidebar-active/70 hover:text-sidebar-text',
                  )}
                >
                  <span title={item.label} className="relative inline-flex items-center">
                    <Icon
                      className={cn(
                        'h-5 w-5 shrink-0 transition-colors duration-150 ease-ui',
                        active
                          ? 'text-surface-bone'
                          : 'text-sidebar-muted group-hover:text-sidebar-text',
                      )}
                    />
                  </span>

                  {!rail && (
                    <span className="truncate">{item.label}</span>
                  )}

                  {item.id === 'notifications' &&
                    unreadNotificationCount > 0 && (
                      <span
                        className={cn(
                          'tabular-data inline-flex items-center justify-center rounded-full bg-surface-bone font-semibold text-brand-primary',
                          rail
                            ? 'absolute -top-1 -right-1 z-10 w-4 h-4 rounded-full bg-surface-bone text-[10px] font-semibold text-brand-primary flex items-center justify-center px-0'
                            : 'ml-auto h-5 min-w-5 text-[11px] px-1.5',
                        )}
                        aria-label={`${unreadNotificationCount} unread notifications`}
                      >
                        {unreadNotificationCount > 99
                          ? '99+'
                          : rail && unreadNotificationCount > 9
                            ? '9+'
                            : unreadNotificationCount}
                      </span>
                    )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {!rail && (
        <div className="border-t border-white/10 p-4">
          <div className="rounded-card border border-white/10 bg-sidebar-active/70 p-3.5">
            <p className="text-xs font-semibold text-sidebar-text">
              Library Hours
            </p>

            <p className="tabular-data mt-1 text-xs text-sidebar-muted">
              Mon–Sat · 9:00 AM – 4:30 PM
            </p>
          </div>
        </div>
      )}
    </aside>
  );
}
