import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import { MobileNav } from '@/components/layout/MobileNav';
import { getUnreadNotificationCount } from '@/services/notifications';

import {
  canAccessView,
} from '@/lib/permissions';

import type {
  NavItem,
  Profile,
  ViewId,
} from '@/types';

interface AppLayoutProps {
  activeView: ViewId;
  onNavigate: (view: ViewId) => void;
  onLogout: () => void;
  navItems: NavItem[];
  profile: Profile;
  roleLabel: string;
  roleDescription: string;
  children: React.ReactNode;
}

/**
 * Persisted desktop sidebar pin preference.
 * When unpinned, the desktop sidebar starts as the slim rail and expands on hover.
 */
const SIDEBAR_PINNED_KEY = 'department-library:sidebar-pinned';

export function AppLayout({
  activeView,
  onNavigate,
  onLogout,
  navItems,
  profile,
  roleLabel,
  children,
}: AppLayoutProps) {
  const [
    mobileNavOpen,
    setMobileNavOpen,
  ] = useState(false);

  const [unreadNotificationCount, setUnreadNotificationCount] =
    useState(0);

  const [sidebarPinned, setSidebarPinned] = useState(false);

  useEffect(() => {
    let persisted: boolean | null = null;
    try {
      const raw = localStorage.getItem(SIDEBAR_PINNED_KEY);
      persisted =
        raw === 'true'
          ? true
          : raw === 'false'
            ? false
            : null;
    } catch {
      // localStorage unavailable or blocked: default to unpinned rail.
    }

    setSidebarPinned(persisted ?? false);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        SIDEBAR_PINNED_KEY,
        String(sidebarPinned),
      );
    } catch {
      // Best-effort persistence only.
    }
  }, [sidebarPinned]);

  const refreshUnreadNotificationCount = useCallback(async () => {
    try {
      const count = await getUnreadNotificationCount();
      setUnreadNotificationCount(count);
    } catch {
      // The badge is best-effort chrome; never block navigation on it.
    }
  }, []);

  useEffect(() => {
    void refreshUnreadNotificationCount();
  }, [refreshUnreadNotificationCount, activeView]);

  /*
   * Defensive navigation filtering.
   *
   * App.tsx already provides role-filtered navigation,
   * but the layout applies the role permission check again.
   *
   * This prevents an incorrectly supplied NavItem from
   * becoming visible to a role that should not have access.
   */
  const allowedNavItems = useMemo(
    () =>
      navItems.filter((item) =>
        canAccessView(
          profile.role,
          item.id,
        ),
      ),
    [navItems, profile.role],
  );

  /*
   * Defensive navigation guard.
   *
   * Components should normally only call onNavigate with
   * permitted views, but this prevents navigation to a
   * restricted view if that ever happens.
   */
  function handleNavigate(view: ViewId) {
    if (
      !canAccessView(
        profile.role,
        view,
      )
    ) {
      return;
    }

    setMobileNavOpen(false);
    onNavigate(view);
  }

  /*
   * Keep the currently selected view valid for the
   * authenticated user's role.
   */
  const safeActiveView =
    canAccessView(
      profile.role,
      activeView,
    )
      ? activeView
      : 'dashboard';

  return (
    <div className="flex h-screen overflow-hidden bg-surface-workspace">
      {/* Desktop sidebar */}
      <div className="hidden lg:block">
        <Sidebar
          activeView={safeActiveView}
          onNavigate={handleNavigate}
          navItems={allowedNavItems}
          desktop
          collapsed={!sidebarPinned}
          pinned={sidebarPinned}
          onTogglePinned={() =>
            setSidebarPinned((prev) => !prev)
          }
          unreadNotificationCount={unreadNotificationCount}
        />
      </div>

      {/* Mobile drawer */}
      <MobileNav
        open={mobileNavOpen}
        activeView={safeActiveView}
        onClose={() =>
          setMobileNavOpen(false)
        }
        onNavigate={handleNavigate}
        navItems={allowedNavItems}
        unreadNotificationCount={unreadNotificationCount}
      />

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeView={safeActiveView}
          onOpenMobileNav={() =>
            setMobileNavOpen(true)
          }
          onLogout={onLogout}
          onNavigate={handleNavigate}
          profile={profile}
          roleLabel={roleLabel}
          unreadNotificationCount={unreadNotificationCount}
        />

        <main className="scrollbar-thin flex-1 overflow-y-auto overflow-x-hidden">
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
