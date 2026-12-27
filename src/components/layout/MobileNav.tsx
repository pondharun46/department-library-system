import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

import { Sidebar } from '@/components/layout/Sidebar';
import { cn } from '@/utils';

import type {
  NavItem,
  RoleId,
  ViewId,
} from '@/types';

interface MobileNavProps {
  open: boolean;
  activeView: ViewId;
  onClose: () => void;
  onNavigate: (view: ViewId) => void;
  navItems: NavItem[];
  role?: RoleId;
  unreadNotificationCount?: number;
}

export function MobileNav({
  open,
  activeView,
  onClose,
  onNavigate,
  navItems,
  role,
  unreadNotificationCount,
}: MobileNavProps) {
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }

    const frame = requestAnimationFrame(() => {
      setEntered(true);
    });

    const handleKeyDown = (
      event: KeyboardEvent,
    ) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener(
      'keydown',
      handleKeyDown,
    );

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener(
        'keydown',
        handleKeyDown,
      );
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Navigation menu"
    >
      <div
        className={cn(
          'absolute inset-0 bg-ink-primary/40 backdrop-blur-sm transition-opacity duration-ui ease-ui motion-reduce:transition-none',
          entered ? 'opacity-100' : 'opacity-0',
        )}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className={cn(
          'absolute left-0 top-0 h-full w-[260px] max-w-[85vw] overflow-x-hidden shadow-elevated transition-transform duration-[220ms] ease-drawer motion-reduce:translate-x-0 motion-reduce:transition-opacity',
          entered
            ? 'translate-x-0 opacity-100'
            : '-translate-x-full opacity-0',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 bg-sidebar-bg px-4">
          <span className="text-sm font-semibold text-sidebar-text">
            Menu
          </span>

          <button
            type="button"
            onClick={onClose}
            className="transition-press inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-sidebar-muted hover:bg-sidebar-active hover:text-sidebar-text focus-visible:ring-2 focus-visible:ring-surface-bone focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar-bg"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <Sidebar
          activeView={activeView}
          onNavigate={(view) => {
            onNavigate(view);
            onClose();
          }}
          navItems={navItems}
          role={role}
          unreadNotificationCount={unreadNotificationCount}
          className="h-[calc(100%-4rem)] w-full border-r-0"
        />
      </div>
    </div>
  );
}
