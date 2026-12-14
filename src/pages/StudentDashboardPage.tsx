import { useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CircleDollarSign,
  User,
} from 'lucide-react';

import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { getLocalCalendarDate, signOut } from '@/services/auth';
import { Spinner } from '@/components/ui/Spinner';

import type { ViewId } from '@/types';

interface StudentDashboardPageProps {
  onNavigate: (view: ViewId) => void;
}

interface Membership {
  id: string;
  member_code: string;
  membership_type: string;
  max_books: number;
  membership_date: string;
  expiry_date: string | null;
  is_active: boolean;
}

interface DashboardStats {
  issuedBooks: number;
  overdueBooks: number;
  outstandingFine: number;
}

export function StudentDashboardPage({
  onNavigate,
}: StudentDashboardPageProps) {
  const { profile } = useAuth();

  const [membership, setMembership] =
    useState<Membership | null>(null);

  const [stats, setStats] = useState<DashboardStats>({
    issuedBooks: 0,
    overdueBooks: 0,
    outstandingFine: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  /*
   * The student navigation is provided by AppLayout and the sidebar.
   * onNavigate is used by the Issued Books stat below to jump
   * straight to the member's My Loans self-service view.
   */

  useEffect(() => {
    async function loadDashboard() {
      if (!profile) {
        setLoading(false);
        return;
      }

      try {
        setError('');

        /*
         * Membership belongs to the authenticated student's profile.
         * We intentionally do not accept a member ID from the URL.
         */
        const { data: memberData, error: memberError } =
          await supabase
            .from('members')
            .select(
            'id, member_code, membership_type, max_books, membership_date, expiry_date, is_active'
            )
            .eq('profile_id', profile.id)
            .maybeSingle();

        if (memberError) {
          throw memberError;
        }

        if (!memberData || memberData.is_active !== true) {
          await signOut().catch((signOutError) => {
            console.error('[student-dashboard] Unable to sign out inactive membership:', signOutError);
          });
          window.location.replace('/student-login');
          return;
        }

        setMembership(memberData as Membership);

        const today = getLocalCalendarDate();

        const {
          data: loans,
          error: loansError,
        } = await supabase
          .from('loans')
          .select(
            'id, due_date, returned_at'
          )
          .eq(
            'member_id',
            memberData.id
          );

        if (loansError) {
          throw loansError;
        }

        const activeLoans =
          loans?.filter(
            (loan) => !loan.returned_at
          ) ?? [];

        const overdueLoans =
          activeLoans.filter(
            (loan) =>
              loan.due_date.slice(0, 10) < today
          );

        const {
          data: fines,
          error: finesError,
        } = await supabase
          .from('fines')
          .select(
            'amount, status'
          )
          .eq(
            'member_id',
            memberData.id
          );

        if (finesError) {
          throw finesError;
        }

        const outstandingFine =
          fines
            ?.filter(
              (fine) =>
                fine.status !== 'paid' &&
                fine.status !== 'waived'
            )
            .reduce(
              (total, fine) =>
                total +
                Number(
                  fine.amount || 0
                ),
              0
            ) ?? 0;

        setStats({
          issuedBooks:
            activeLoans.length,
          overdueBooks:
            overdueLoans.length,
          outstandingFine,
        });
      } catch (err) {
        console.error(
          '[student-dashboard] Failed to load dashboard:',
          err
        );

        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load your library dashboard.'
        );
      } finally {
        setLoading(false);
      }
    }

    void loadDashboard();
  }, [profile]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <Spinner label="Loading your library account…" />
      </div>
    );
  }

  if (!profile) {
    window.location.href =
      '/student-login';

    return null;
  }

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <div className="mb-8">
        <p className="text-sm font-medium text-primary-700">
          Student Portal
        </p>

        <h2 className="mt-1 font-serif text-3xl font-semibold text-gray-900">
          Welcome, {profile.full_name || 'Student'}
        </h2>

        <p className="mt-2 text-sm text-gray-500">
          Manage your library account and track your books.
        </p>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-6 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
          {error}
        </div>
      )}

      {/* Profile */}
      <section className="mb-6 rounded-xl border border-gray-200 bg-white p-6">
        <div className="mb-5 flex items-center gap-2">
          <User className="h-5 w-5 text-primary-700" />

          <h3 className="font-serif text-lg font-semibold text-gray-900">
            My Profile
          </h3>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
              Name
            </p>

            <p className="mt-1 text-sm font-medium text-gray-900">
              {profile.full_name || '—'}
            </p>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
              College Email
            </p>

            <p className="mt-1 break-all text-sm font-medium text-gray-900">
              {profile.email}
            </p>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
              Register Number
            </p>

            <p className="mt-1 text-sm font-medium text-gray-900">
              {profile.register_number || '—'}
            </p>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
              Department
            </p>

            <p className="mt-1 text-sm font-medium text-gray-900">
              {profile.department || '—'}
            </p>
          </div>
        </div>
      </section>

      {/* Membership */}
      <section className="mb-6 rounded-xl border border-gray-200 bg-white p-6">
        <div className="mb-5 flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-primary-700" />

          <h3 className="font-serif text-lg font-semibold text-gray-900">
            Library Membership
          </h3>
        </div>

        {!membership ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
            <p className="font-medium text-amber-900">
              No library membership assigned
            </p>

            <p className="mt-1 text-sm text-amber-700">
              Your student account has been created, but a
              librarian must assign your library membership
              before you can borrow books.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                Member ID
              </p>

              <p className="mt-1 text-sm font-semibold text-gray-900">
                {membership.member_code}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                Membership Type
              </p>

              <p className="mt-1 text-sm font-medium capitalize text-gray-900">
                {membership.membership_type}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                Borrowing Limit
              </p>

              <p className="mt-1 text-sm font-medium text-gray-900">
                {membership.max_books} books
              </p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                Status
              </p>

              <span
                className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                  membership.is_active
                    ? 'bg-green-100 text-green-700'
                    : 'bg-gray-100 text-gray-600'
                }`}
              >
                {membership.is_active
                  ? 'Active'
                  : 'Inactive'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Statistics */}
      <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {/* Issued Books */}
        <button
          type="button"
          onClick={() => onNavigate('my-loans')}
          className="rounded-xl border border-gray-200 bg-white p-6 text-left transition hover:border-primary-300 hover:shadow-sm"
          title="View My Loans"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">
                Issued Books
              </p>

              <p className="mt-2 text-3xl font-semibold text-gray-900">
                {stats.issuedBooks}
              </p>

              <p className="mt-1 text-xs font-medium text-primary-700">
                View My Loans
              </p>
            </div>

            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
              <BookOpen className="h-5 w-5" />
            </div>
          </div>
        </button>

        {/* Overdue Books */}
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">
                Overdue Books
              </p>

              <p className="mt-2 text-3xl font-semibold text-gray-900">
                {stats.overdueBooks}
              </p>
            </div>

            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <CalendarDays className="h-5 w-5" />
            </div>
          </div>
        </div>

        {/* Outstanding Fine */}
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">
                Outstanding Fine
              </p>

              <p className="mt-2 text-3xl font-semibold text-gray-900">
                ₹{stats.outstandingFine.toFixed(2)}
              </p>
            </div>

            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-red-50 text-red-700">
              <CircleDollarSign className="h-5 w-5" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
