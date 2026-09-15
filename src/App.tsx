import { useEffect, useState } from 'react';

import { FinesPage } from '@/pages/FinesPage';
import { LabManualPage } from '@/pages/LabManualPage';
import { LoginPage } from '@/pages/LoginPage';
import { StudentDashboardPage } from '@/pages/StudentDashboardPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { BooksPage } from '@/pages/BooksPage';
import { MembersPage } from '@/pages/MembersPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { IssueReturnPage } from '@/pages/IssueReturnPage';
import { ReservationsPage } from '@/pages/ReservationsPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { OverdueBooksPage } from '@/pages/OverdueBooksPage';
import { PlaceholderPage } from '@/pages/PlaceholderPage';

import { AppLayout } from '@/layouts/AppLayout';
import { Spinner } from '@/components/ui/Spinner';

import { useAuth } from '@/hooks/useAuth';

import {
  canAccessView,
  getAllowedNavItems,
  getRoleLabel,
  getRoleDescription,
} from '@/lib/permissions';

import type { ViewId } from '@/types';

export default function App() {
  const {
    session,
    profile,
    loading,
    logout,
  } = useAuth();

  const [activeView, setActiveView] =
    useState<ViewId>('dashboard');

  const pathname =
    window.location.pathname;

  /* ---------------------------------------------------------------------- */
  /* VIEW ACCESS                                                             */
  /* ---------------------------------------------------------------------- */

  useEffect(() => {
    if (
      profile &&
      !canAccessView(
        profile.role,
        activeView,
      )
    ) {
      setActiveView('dashboard');
    }
  }, [profile, activeView]);

  /* ---------------------------------------------------------------------- */
  /* LOADING                                                                 */
  /* ---------------------------------------------------------------------- */

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <Spinner label="Loading…" />
      </div>
    );
  }

  /* ---------------------------------------------------------------------- */
  /* PUBLIC REGISTRATION DISABLED                                            */
  /* ---------------------------------------------------------------------- */

  /*
   * User accounts are now created only by the Administrator
   * through the Member Module.
   *
   * The old StudentRegistrationPage is intentionally no longer
   * reachable through the application.
   *
   * This keeps the old component available temporarily so that
   * removing it later does not happen before the new provisioning
   * flow has been fully tested.
   */
  if (pathname === '/student-register') {
    return <LoginPage />;
  }

  /* ---------------------------------------------------------------------- */
  /* COMMON LOGIN                                                            */
  /* ---------------------------------------------------------------------- */

  /*
   * There is only one login page for every role:
   *
   * Administrator
   * Librarian
   * HOD
   * Staff
   * Faculty
   * Student
   *
   * /student-login is kept as a compatibility route and uses
   * the same LoginPage.
   */
  if (
    pathname === '/student-login' &&
    (!session || !profile)
  ) {
    return <LoginPage />;
  }

  /* ---------------------------------------------------------------------- */
  /* NOT AUTHENTICATED                                                       */
  /* ---------------------------------------------------------------------- */

  if (!session || !profile) {
    return <LoginPage />;
  }

  /* ---------------------------------------------------------------------- */
  /* PAGE ROUTING                                                             */
  /* ---------------------------------------------------------------------- */

  function renderStudentView() {
    switch (activeView) {
      case 'dashboard':
        return (
          <StudentDashboardPage
            onNavigate={setActiveView}
          />
        );

      case 'books':
        return <BooksPage />;

      case 'reports':
        return <ReportsPage />;

      case 'lab-manual':
        return <LabManualPage />;

      case 'reservations':
        return <ReservationsPage />;

      case 'fines':
        return <FinesPage />;

      case 'overdue-books':
        return <OverdueBooksPage />;

      case 'notifications':
        return <NotificationsPage />;

      default:
        return (
          <StudentDashboardPage
            onNavigate={setActiveView}
          />
        );
    }
  }

  function renderManagementView() {
    switch (activeView) {
      case 'dashboard':
        return (
          <DashboardPage
            onNavigate={setActiveView}
          />
        );

      case 'books':
        return <BooksPage />;

      case 'members':
        return <MembersPage />;

      case 'issue-return':
        return <IssueReturnPage />;

      case 'reservations':
        return <ReservationsPage />;

      case 'fines':
        return <FinesPage />;

      case 'overdue-books':
        return <OverdueBooksPage />;

      case 'notifications':
        return <NotificationsPage />;

      case 'reports':
        return <ReportsPage />;

      case 'lab-manual':
        return <LabManualPage />;

      case 'settings':
        return (
          <PlaceholderPage
            view="settings"
            description="Configure library policies, categories, and system preferences."
          />
        );

      default:
        return (
          <DashboardPage
            onNavigate={setActiveView}
          />
        );
    }
  }

  /* ---------------------------------------------------------------------- */
  /* STUDENT PORTAL                                                          */
  /* ---------------------------------------------------------------------- */

  /*
   * Students use the same AppLayout as the rest of the application.
   *
   * This gives students:
   *
   * - the existing vertical sidebar
   * - the existing top bar
   * - the existing mobile navigation
   * - role-based navigation filtering
   *
   * Student-visible modules are controlled by permissions.ts.
   *
   * The student cannot access management-only modules because
   * canAccessView() is enforced by AppLayout as well.
   */
  if (profile.role === 'student') {
    const allowedNavItems =
      getAllowedNavItems(profile.role);

    return (
      <AppLayout
        activeView={activeView}
        onNavigate={setActiveView}
        onLogout={logout}
        navItems={allowedNavItems}
        profile={profile}
        roleLabel={getRoleLabel(profile.role)}
        roleDescription={getRoleDescription(
          profile.role,
        )}
      >
        {renderStudentView()}
      </AppLayout>
    );
  }

  /* ---------------------------------------------------------------------- */
  /* MANAGEMENT NAVIGATION                                                  */
  /* ---------------------------------------------------------------------- */

  const allowedNavItems =
    getAllowedNavItems(profile.role);

  /* ---------------------------------------------------------------------- */
  /* MANAGEMENT APPLICATION LAYOUT                                          */
  /* ---------------------------------------------------------------------- */

  return (
    <AppLayout
      activeView={activeView}
      onNavigate={setActiveView}
      onLogout={logout}
      navItems={allowedNavItems}
      profile={profile}
      roleLabel={getRoleLabel(profile.role)}
      roleDescription={getRoleDescription(
        profile.role,
      )}
    >
      {renderManagementView()}
    </AppLayout>
  );
}
