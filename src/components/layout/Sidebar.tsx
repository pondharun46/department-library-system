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
        'flex h-full w-64 flex-col border-r border-rit-surface-border bg-white',
        className,
      )}
    >
      <div className="flex h-16 items-center border-b border-rit-surface-border px-5">
        <Logo />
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
                    'group relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-press',
                    active
                      ? 'bg-rit-navy-tint font-semibold text-rit-navy shadow-[inset_3px_0_0_#1B2A59]'
                      : 'text-rit-surface-body hover:bg-rit-surface-canvas hover:text-rit-navy',
                  )}
                >
                  <Icon
                    className={cn(
                      'h-5 w-5 shrink-0 transition-colors duration-150 ease-ui',
                      active
                        ? 'text-rit-navy'
                        : 'text-slate-400 group-hover:text-rit-navy',
                    )}
                  />

                  <span className="truncate">{item.label}</span>

                  {item.id === 'notifications' &&
                    unreadNotificationCount > 0 && (
                      <span
                        className="tabular-data ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rit-orange px-1.5 text-[11px] font-semibold text-white"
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

      <div className="border-t border-rit-surface-border p-4">
        <div className="rounded-xl border border-rit-surface-border bg-rit-surface-canvas p-3.5">
          <p className="text-xs font-semibold text-rit-navy">
            Library Hours
          </p>

          <p className="tabular-data mt-1 text-xs text-rit-surface-body">
            Mon–Fri · 8:00 AM – 8:00 PM
          </p>

          <p className="tabular-data text-xs text-rit-surface-body">
            Sat · 9:00 AM – 5:00 PM
          </p>
        </div>
      </div>
    </aside>
  );
}
