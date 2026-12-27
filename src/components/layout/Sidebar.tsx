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
}

export function Sidebar({
  activeView,
  onNavigate,
  navItems,
  role,
  className,
  unreadNotificationCount = 0,
}: SidebarProps) {
  const visibleNavItems = role
    ? navItems.filter((item) =>
        canAccessView(role, item.id),
      )
    : navItems;

  function handleNavigate(view: ViewId) {
    if (
      role &&
      !canAccessView(role, view)
    ) {
      return;
    }

    onNavigate(view);
  }

  return (
    <aside
      className={cn(
        'flex h-full w-[260px] flex-col border-r border-brand-hover bg-sidebar-bg text-sidebar-text',
        className,
      )}
    >
      <div className="flex h-16 items-center border-b border-white/10 px-5">
        <Logo className="[&_div:first-child]:bg-sidebar-active [&_div:first-child]:text-brass [&_div:first-child]:ring-1 [&_div:first-child]:ring-white/10 [&_p:first-child]:text-sidebar-text [&_p:last-child]:text-sidebar-muted" />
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
                  <Icon
                    className={cn(
                      'h-5 w-5 shrink-0 transition-colors duration-150 ease-ui',
                      active
                        ? 'text-surface-bone'
                        : 'text-sidebar-muted group-hover:text-sidebar-text',
                    )}
                  />

                  <span className="truncate">{item.label}</span>

                  {item.id === 'notifications' &&
                    unreadNotificationCount > 0 && (
                      <span
                        className="tabular-data ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-surface-bone px-1.5 text-[11px] font-semibold text-brand-primary"
                        aria-label={`${unreadNotificationCount} unread notifications`}
                      >
                        {unreadNotificationCount > 99
                          ? '99+'
                          : unreadNotificationCount}
                      </span>
                    )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-white/10 p-4">
        <div className="rounded-card border border-white/10 bg-sidebar-active/70 p-3.5">
          <p className="text-xs font-semibold text-sidebar-text">
            Library Hours
          </p>

          <p className="tabular-data mt-1 text-xs text-sidebar-muted">
            Mon–Fri · 8:00 AM – 8:00 PM
          </p>

          <p className="tabular-data text-xs text-sidebar-muted">
            Sat · 9:00 AM – 5:00 PM
          </p>
        </div>
      </div>
    </aside>
  );
}
