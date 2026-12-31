import { lazy, Suspense, useCallback, useEffect, useState } from 'react';

// Eager imports: login and auth landing pages plus the app shell render on
// first paint (or in time-sensitive token flows), so they stay in the entry
// chunk.
import { LoginPage } from '@/pages/LoginPage';
import { PasswordSetupPage } from '@/pages/PasswordSetupPage';
import { InvitationAcceptancePage } from '@/pages/InvitationAcceptancePage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage';
import { StudentLoginPage } from '@/pages/StudentLoginPage';

// Lazy imports: authenticated views are only reachable after sign-in, so
// each gets its own chunk loaded on first navigation. Pages use named
// exports, hence the `.then` default mapping. Page-only services follow
// their page into its chunk automatically.
const AuditLogsPage = lazy(() =>
  import('@/pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })),
);
const BooksPage = lazy(() =>
  import('@/pages/BooksPage').then((m) => ({ default: m.BooksPage })),
);
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const FinesPage = lazy(() =>
  import('@/pages/FinesPage').then((m) => ({ default: m.FinesPage })),
);
const IssueReturnPage = lazy(() =>
  import('@/pages/IssueReturnPage').then((m) => ({
    default: m.IssueReturnPage,
  })),
);
const LabManualPage = lazy(() =>
  import('@/pages/LabManualPage').then((m) => ({ default: m.LabManualPage })),
);
const MembersPage = lazy(() =>
  import('@/pages/MembersPage').then((m) => ({ default: m.MembersPage })),
);
const MyLoansPage = lazy(() =>
  import('@/pages/MyLoansPage').then((m) => ({ default: m.MyLoansPage })),
);
const NotificationsPage = lazy(() =>
  import('@/pages/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
);
const OverdueBooksPage = lazy(() =>
  import('@/pages/OverdueBooksPage').then((m) => ({
    default: m.OverdueBooksPage,
  })),
);
const LibrarySettingsPage = lazy(() =>
  import('@/pages/PlaceholderPage').then((m) => ({
    default: m.LibrarySettingsPage,
  })),
);
const ReportsPage = lazy(() =>
  import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const ReservationsPage = lazy(() =>
  import('@/pages/ReservationsPage').then((m) => ({
    default: m.ReservationsPage,
  })),
);
const StudentDashboardPage = lazy(() =>
  import('@/pages/StudentDashboardPage').then((m) => ({
    default: m.StudentDashboardPage,
  })),
);

import { AppLayout } from '@/layouts/AppLayout';
import { CommandPalette } from '@/components/ui/CommandPalette';
import { ShortcutsModal } from '@/components/ui/ShortcutsModal';
import { Spinner } from '@/components/ui/Spinner';
import { ToastProvider } from '@/components/ui/Toast';
import { LibraryAssistantWidget } from '@/components/LibraryAssistantWidget';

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

interface PasswordResetRouteState {
  isForgotPasswordRoute: boolean;
  isResetPasswordRoute: boolean;
  hasAuthError: boolean;
  tokenHash: string;
  email: string;
}

const EMPTY_PASSWORD_RESET_ROUTE: PasswordResetRouteState = {
  isForgotPasswordRoute: false,
  isResetPasswordRoute: false,
  hasAuthError: false,
  tokenHash: '',
  email: '',
};

function parsePasswordResetRouteFromHash(
  hash: string,
): PasswordResetRouteState {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryIndex = raw.indexOf('?');
  const route = queryIndex >= 0 ? raw.slice(0, queryIndex) : raw;

  const params = new URLSearchParams(
    queryIndex >= 0 ? raw.slice(queryIndex + 1) : '',
  );

  if (route === 'forgot-password') {
    return {
      ...EMPTY_PASSWORD_RESET_ROUTE,
      isForgotPasswordRoute: true,
      email: params.get('email')?.trim() ?? '',
    };
  }

  if (route === 'reset-password') {
    return {
      ...EMPTY_PASSWORD_RESET_ROUTE,
      isResetPasswordRoute: true,
      // Supabase appends #error=...&error_description=... to redirectTo
      // when the recovery link is expired or invalid.
      hasAuthError: params.has('error'),
      tokenHash: params.get('token_hash')?.trim() ?? '',
    };
  }

  return EMPTY_PASSWORD_RESET_ROUTE;
}

function clearHashRoute() {
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${window.location.search}`,
  );
}

export default function App() {
  const {
    session,
    profile,
    loading,
    logout,
    isPasswordRecovery,
  } = useAuth();

  const [activeView, setActiveView] =
    useState<ViewId>('dashboard');

  const [showShortcuts, setShowShortcuts] = useState(false);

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

  const [passwordResetRoute, setPasswordResetRoute] =
    useState<PasswordResetRouteState>(() =>
      parsePasswordResetRouteFromHash(window.location.hash),
    );

  const handlePasswordResetExit = useCallback(() => {
    clearHashRoute();
    setPasswordResetRoute(EMPTY_PASSWORD_RESET_ROUTE);
  }, []);

  useEffect(() => {
    const syncHashRoutes = () => {
      setInvitationRoute(parseInvitationRouteFromHash(window.location.hash));
      setPasswordResetRoute(
        parsePasswordResetRouteFromHash(window.location.hash),
      );
    };

    window.addEventListener('hashchange', syncHashRoutes);
    return () => window.removeEventListener('hashchange', syncHashRoutes);
  }, []);

  /* ---------------------------------------------------------------------- */
  /* KEYBOARD SHORTCUTS                                                     */
  /* ---------------------------------------------------------------------- */

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target?.isContentEditable ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (isEditable) {
        return;
      }

      if (event.key === '?') {
        event.preventDefault();
        setShowShortcuts((current) => !current);
        return;
      }

      if (event.key === '/') {
        event.preventDefault();
        const searchInput = document.querySelector<HTMLInputElement>(
          'input[type="search"], input[placeholder*="Search" i]',
        );
        searchInput?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  /* ---------------------------------------------------------------------- */
  /* VIEW ACCESS                                                            */
  /* ---------------------------------------------------------------------- */

  useEffect(() => {
    if (
      profile &&
      !canAccessView(
        profile.role,
        activeView,
      )
    ) {
      const defaultViews: ViewId[] = [
        'dashboard',
        'books',
        'members',
        'issue-return',
        'reservations',
        'fines',
        'overdue-books',
        'my-loans',
        'notifications',
        'reports',
        'lab-manual',
        'settings',
        'audit-logs',
      ];
      setActiveView(
        defaultViews.find(
          (v) => canAccessView(profile.role, v),
        ) ?? 'dashboard',
      );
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

  // Password recovery landing: rendered before the auth loading check and
  // dashboard so a recovery session never drops the user straight into the
  // application. Token-hash links (template-generated) are verified
  // explicitly; implicit-flow links establish the session automatically and
  // fire PASSWORD_RECOVERY in useAuth.
  if (
    passwordResetRoute.isResetPasswordRoute ||
    (isPasswordRecovery &&
      !passwordResetRoute.isForgotPasswordRoute &&
      !invitationRoute.isInvitationRoute)
  ) {
    return (
      <ResetPasswordPage
        tokenHash={
          passwordResetRoute.hasAuthError
            ? undefined
            : passwordResetRoute.tokenHash || undefined
        }
        onReturnToSignIn={handlePasswordResetExit}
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
    if (passwordResetRoute.isForgotPasswordRoute) {
      return (
        <ForgotPasswordPage
          initialEmail={passwordResetRoute.email}
          onReturnToSignIn={handlePasswordResetExit}
        />
      );
    }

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
  const allowedNavItems =
    getAllowedNavItems(profile.role);

  const studentShell = (
    <AppLayout
      activeView={activeView}
      onNavigate={setActiveView}
      onLogout={logout}
      navItems={allowedNavItems}
      profile={profile}
      roleLabel={getRoleLabel(profile.role)}
      roleDescription={getRoleDescription(profile.role)}
    >
      <Suspense
        fallback={
          <div className="flex justify-center py-16">
            <Spinner label="Loading…" />
          </div>
        }
      >
        {renderStudentView()}
      </Suspense>
    </AppLayout>
  );

  const managementShell = (
    <AppLayout
      activeView={activeView}
      onNavigate={setActiveView}
      onLogout={logout}
      navItems={allowedNavItems}
      profile={profile}
      roleLabel={getRoleLabel(profile.role)}
      roleDescription={getRoleDescription(profile.role)}
    >
      <Suspense
        fallback={
          <div className="flex justify-center py-16">
            <Spinner label="Loading…" />
          </div>
        }
      >
        {renderManagementView()}
      </Suspense>
    </AppLayout>
  );

  return (
    <>
      <ToastProvider>
        {profile.role === "student" ? studentShell : managementShell}
        <LibraryAssistantWidget />
      </ToastProvider>
      <CommandPalette
        profile={profile}
        onNavigate={setActiveView}
      />
      <ShortcutsModal
        open={showShortcuts}
        onClose={() => setShowShortcuts(false)}
      />
    </>
  );
}
