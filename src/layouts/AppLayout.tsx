import { useState } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import { MobileNav } from '@/components/layout/MobileNav';
import type { NavItem, Profile, ViewId } from '@/types';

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

export function AppLayout({
  activeView,
  onNavigate,
  onLogout,
  navItems,
  profile,
  roleLabel,
  children,
}: AppLayoutProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Desktop sidebar */}
      <div className="hidden lg:block">
        <Sidebar activeView={activeView} onNavigate={onNavigate} navItems={navItems} />
      </div>

      {/* Mobile drawer */}
      <MobileNav
        open={mobileNavOpen}
        activeView={activeView}
        onClose={() => setMobileNavOpen(false)}
        onNavigate={onNavigate}
        navItems={navItems}
      />

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeView={activeView}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onLogout={onLogout}
          profile={profile}
          roleLabel={roleLabel}
        />
        <main className="scrollbar-thin flex-1 overflow-y-auto">
          <div className="mx-auto max-w-7xl px-4 py-6 md:px-6 lg:px-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
