import { Spinner } from '@/components/ui/Spinner';
import { useAuth } from '@/hooks/useAuth';
import { canAccessView } from '@/lib/permissions';
import type { RoleId, ViewId } from '@/types';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: RoleId[];
  requiredView?: ViewId;
}

export function ProtectedRoute({ children, allowedRoles, requiredView }: ProtectedRouteProps) {
  const { session, profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <Spinner label="Checking your session…" />
      </div>
    );
  }

  if (!session || !profile) {
    return <LoginPageRedirect />;
  }

  const roleAllowed = !allowedRoles || allowedRoles.includes(profile.role);
  const viewAllowed = !requiredView || canAccessView(profile.role, requiredView);

  if (!roleAllowed || !viewAllowed) {
    return <DashboardRedirect />;
  }

  return <>{children}</>;
}

function LoginPageRedirect() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="text-center">
        <Spinner label="Redirecting to login…" />
      </div>
    </div>
  );
}

function DashboardRedirect() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="text-center">
        <Spinner label="Redirecting to dashboard…" />
      </div>
    </div>
  );
}
