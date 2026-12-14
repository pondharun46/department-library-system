import { useEffect } from 'react';
import { X } from 'lucide-react';

import { Sidebar } from '@/components/layout/Sidebar';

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
  useEffect(() => {
    if (!open) return;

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
        className="absolute inset-0 bg-primary-950/40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="absolute left-0 top-0 h-full shadow-xl">
        <div className="flex h-16 items-center justify-between border-b border-gray-200 bg-white pr-4">
          <span className="text-sm font-medium text-gray-500">
            Menu
          </span>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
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
