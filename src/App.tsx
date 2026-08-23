import { useState, useEffect } from 'react';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { PlaceholderPage } from '@/pages/PlaceholderPage';
import { AppLayout } from '@/layouts/AppLayout';
import { Spinner } from '@/components/ui/Spinner';
import { useAuth } from '@/hooks/useAuth';
import { canAccessView, getAllowedNavItems, getRoleLabel, getRoleDescription } from '@/lib/permissions';
import type { ViewId } from '@/types';

export default function App() {
  const { session, profile, loading, logout } = useAuth();
  const [activeView, setActiveView] = useState<ViewId>('dashboard');

  // If the user's role doesn't allow the current view, fall back to dashboard.
  useEffect(() => {
    if (profile && !canAccessView(profile.role, activeView)) {
      setActiveView('dashboard');
    }
  }, [profile, activeView]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <Spinner label="Loading…" />
      </div>
    );
  }

  if (!session || !profile) {
    return <LoginPage />;
  }

  function renderView() {
    switch (activeView) {
      case 'dashboard':
        return <DashboardPage onNavigate={setActiveView} />;
      case 'books':
        return <PlaceholderPage view="books" description="Manage the library catalog, add new titles, and track copies." />;
      case 'members':
        return <PlaceholderPage view="members" description="Register and manage library members and their profiles." />;
      case 'issue-return':
        return <PlaceholderPage view="issue-return" description="Handle book circulation — issue and return transactions." />;
      case 'reservations':
        return <PlaceholderPage view="reservations" description="Manage book reservations and pickup queues." />;
      case 'fines':
        return <PlaceholderPage view="fines" description="Track and collect overdue fines from members." />;
      case 'notifications':
        return <PlaceholderPage view="notifications" description="Send and review library notices and reminders." />;
      case 'reports':
        return <PlaceholderPage view="reports" description="Generate circulation, inventory, and usage reports." />;
      case 'settings':
        return <PlaceholderPage view="settings" description="Configure library policies, categories, and system preferences." />;
      default:
        return <DashboardPage onNavigate={setActiveView} />;
    }
  }

  const allowedNavItems = getAllowedNavItems(profile.role);

  return (
    <AppLayout
      activeView={activeView}
      onNavigate={setActiveView}
      onLogout={logout}
      navItems={allowedNavItems}
      profile={profile}
      roleLabel={getRoleLabel(profile.role)}
      roleDescription={getRoleDescription(profile.role)}
    >
      {renderView()}
    </AppLayout>
  );
}
