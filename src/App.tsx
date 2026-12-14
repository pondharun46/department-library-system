import { useCallback, useEffect, useState } from 'react';

import { AuditLogsPage } from '@/pages/AuditLogsPage';
import { FinesPage } from '@/pages/FinesPage';
import { LabManualPage } from '@/pages/LabManualPage';
import { LoginPage } from '@/pages/LoginPage';
import { PasswordSetupPage } from '@/pages/PasswordSetupPage';
import { InvitationAcceptancePage } from '@/pages/InvitationAcceptancePage';
import { StudentDashboardPage } from '@/pages/StudentDashboardPage';
import { StudentLoginPage } from '@/pages/StudentLoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { BooksPage } from '@/pages/BooksPage';
import { MembersPage } from '@/pages/MembersPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { IssueReturnPage } from '@/pages/IssueReturnPage';
import { ReservationsPage } from '@/pages/ReservationsPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { OverdueBooksPage } from '@/pages/OverdueBooksPage';
import { MyLoansPage } from '@/pages/MyLoansPage';
import { LibrarySettingsPage } from '@/pages/PlaceholderPage';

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

type InvitationVerificationType = 'invite' | 'recovery';

interface InvitationRouteState {
  isInvitationRoute: boolean;
  tokenHash: string;
  verificationType: InvitationVerificationType | null;
}

function parseInvitationRouteFromHash(hash: string): InvitationRouteState {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryIndex = raw.indexOf('?');
  const route = queryIndex >= 0 ? raw.slice(0, queryIndex) : raw;

  if (route !== 'accept-invitation') {
    return { isInvitationRoute: false, tokenHash: '', verificationType: null };
  }

  const query = queryIndex >= 0 ? raw.slice(queryIndex + 1) : '';
  const params = new URLSearchParams(query);
  const keys = [...params.keys()];
  const tokenHashes = params.getAll('token_hash');
  const verificationTypes = params.getAll('type');
  const hasOnlyExpectedParameters = keys.every(
    (key) => key === 'token_hash' || key === 'type',
  );
  const rawType = verificationTypes[0];
  const verificationType: InvitationVerificationType | null =
    verificationTypes.length === 0 || rawType === 'invite'
      ? 'invite'
      : rawType === 'recovery'
        ? 'recovery'
        : null;

  const validParameters =
    hasOnlyExpectedParameters &&
    tokenHashes.length === 1 &&
    verificationTypes.length <= 1;

  return {
    isInvitationRoute: true,
    tokenHash: validParameters ? (tokenHashes[0]?.trim() ?? '') : '',
    verificationType: validParameters ? verificationType : null,
  };
}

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

  const [invitationRoute, setInvitationRoute] = useState<InvitationRouteState>(
    () => parseInvitationRouteFromHash(window.location.hash),
  );

  const handleInvitationExit = useCallback(() => {
    setInvitationRoute({
      isInvitationRoute: false,
      tokenHash: '',
      verificationType: null,
    });
  }, []);

  useEffect(() => {
    const syncInvitationRoute = () => {
      setInvitationRoute(parseInvitationRouteFromHash(window.location.hash));
    };

    window.addEventListener('hashchange', syncInvitationRoute);
    return () => window.removeEventListener('hashchange', syncInvitationRoute);
  }, []);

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

  // Invitation tokens are placed in the URL fragment so link-preview bots
  // can fetch the app page without consuming the one-time Auth token. The
  // recipient must explicitly accept the invitation to call verifyOtp().
  // Render before the auth loading check so verifyOtp() profile loading does
  // not unmount the acceptance screen before history cleanup and onAccepted().
  if (invitationRoute.isInvitationRoute) {
    return (
      <InvitationAcceptancePage
        tokenHash={invitationRoute.tokenHash}
        verificationType={invitationRoute.verificationType}
        onAccepted={handleInvitationExit}
        onReturnToSignIn={handleInvitationExit}
      />
    );
  }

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
  /* NOT AUTHENTICATED                                                       */
  /* ---------------------------------------------------------------------- */

  if (!session || !profile) {
    if (
      pathname === '/student-login' ||
      pathname === '/student-dashboard' ||
      pathname === '/student-register'
    ) {
      return <StudentLoginPage />;
    }

    return <LoginPage />;
  }

  // Newly invited users must choose a private password before
  // entering the application. This metadata flag is UI onboarding
  // state only; authorization continues to use profiles and RLS.
  if (session.user.app_metadata?.needs_password_setup === true) {
    return <PasswordSetupPage />;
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

      case 'my-loans':
        return <MyLoansPage />;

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

      case 'my-loans':
        return <MyLoansPage />;

      case 'notifications':
        return <NotificationsPage />;

      case 'reports':
        return <ReportsPage />;

      case 'lab-manual':
        return <LabManualPage />;

      case 'settings':
        return (
          <LibrarySettingsPage
            title="Settings"
            description="Configure library policies, categories, and system preferences."
          />
        );

      case 'audit-logs':
        return <AuditLogsPage />;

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
