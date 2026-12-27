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
          'absolute inset-0 bg-primary-950/40 backdrop-blur-sm transition-opacity duration-ui ease-ui motion-reduce:transition-none',
          entered ? 'opacity-100' : 'opacity-0',
        )}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className={cn(
          'absolute left-0 top-0 h-full shadow-elevated transition-transform duration-[220ms] ease-drawer motion-reduce:translate-x-0 motion-reduce:transition-opacity',
          entered
            ? 'translate-x-0 opacity-100'
            : '-translate-x-full opacity-0',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-rit-surface-border bg-white px-4">
          <span className="text-sm font-semibold text-rit-navy">
            Menu
          </span>

          <button
            type="button"
            onClick={onClose}
            className="transition-press rounded-lg p-2 text-rit-surface-body hover:bg-rit-surface-canvas hover:text-rit-navy"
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
          className="h-[calc(100%-4rem)] border-r-0"
        />
      </div>
    </div>
  );
}
