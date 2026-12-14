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
        'flex h-full w-64 flex-col border-r border-gray-200 bg-white',
        className,
      )}
    >
      <div className="flex h-16 items-center border-b border-gray-200 px-5">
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
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150',
                    active
                      ? 'bg-primary-50 text-primary-800'
                      : 'text-gray-600 hover:bg-gray-50 hover:text-primary-800',
                  )}
                >
                  <Icon
                    className={cn(
                      'h-5 w-5 shrink-0',
                      active
                        ? 'text-primary-600'
                        : 'text-gray-400',
                    )}
                  />

                  <span>{item.label}</span>

                  {item.id === 'notifications' &&
                    unreadNotificationCount > 0 && (
                      <span
                        className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-error-600 px-1 text-[11px] font-semibold text-white"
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

      <div className="border-t border-gray-200 p-4">
        <div className="rounded-lg bg-primary-50 p-3">
          <p className="text-xs font-medium text-primary-800">
            Library Hours
          </p>

          <p className="mt-1 text-xs text-gray-500">
            Mon–Fri · 8:00 AM – 8:00 PM
          </p>

          <p className="text-xs text-gray-500">
            Sat · 9:00 AM – 5:00 PM
          </p>
        </div>
      </div>
    </aside>
  );
}
