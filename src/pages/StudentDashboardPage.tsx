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
      <div className="flex min-h-[60vh] items-center justify-center rounded-card border border-line bg-surface-card shadow-card">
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
      {/* Page Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-line pb-5">
        <div>
          <span className="inline-flex items-center rounded-full bg-status-available-bg px-2.5 py-0.5 text-xs font-semibold text-status-available-text">
            Student Portal
          </span>

          <h2 className="mt-2 font-serif text-3xl font-normal tracking-tight text-ink-primary">
            Welcome, {profile.full_name || 'Student'}
          </h2>

          <p className="mt-1 text-sm text-ink-secondary">
            Manage your library account and track your borrowed books.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('my-loans')}
          className="btn-primary"
        >
          <BookOpen className="h-4 w-4" />
          View My Loans
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-card border border-status-overdue-text/25 bg-status-overdue-bg px-4 py-3 text-sm text-status-overdue-text">
          {error}
        </div>
      )}

      {/* Statistics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Issued Books */}
        <button
          type="button"
          onClick={() => onNavigate('my-loans')}
          className="card-interactive group p-5 text-left"
          title="View My Loans"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink-secondary">
                Issued Books
              </p>

              <p className="tabular-data mt-2 text-3xl font-semibold text-ink-primary">
                {stats.issuedBooks}
              </p>

              <p className="mt-2 text-xs font-semibold text-brand-primary group-hover:underline">
                View My Loans →
              </p>
            </div>

            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card bg-status-issued-bg text-status-issued-text">
              <BookOpen className="h-5 w-5" />
            </div>
          </div>
        </button>

        {/* Overdue Books */}
        <div className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink-secondary">
                Overdue Books
              </p>

              <p className="tabular-data mt-2 text-3xl font-semibold text-ink-primary">
                {stats.overdueBooks}
              </p>

              <p className="mt-2 text-xs text-ink-secondary">
                {stats.overdueBooks > 0 ? 'Return promptly' : 'All loans on time'}
              </p>
            </div>

            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card bg-status-reserved-bg text-status-reserved-text">
              <CalendarDays className="h-5 w-5" />
            </div>
          </div>
        </div>

        {/* Outstanding Fine */}
        <div className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink-secondary">
                Outstanding Fine
              </p>

              <p className="tabular-data mt-2 text-3xl font-semibold text-ink-primary">
                ₹{stats.outstandingFine.toFixed(2)}
              </p>

              <p className="mt-2 text-xs text-ink-secondary">
                {stats.outstandingFine > 0 ? 'Settle at library desk' : 'No dues pending'}
              </p>
            </div>

            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card bg-status-overdue-bg text-status-overdue-text">
              <CircleDollarSign className="h-5 w-5" />
            </div>
          </div>
        </div>
      </section>

      {/* Profile */}
      <section className="card p-6">
        <div className="mb-5 flex items-center gap-2.5 border-b border-line pb-3.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-status-available-bg text-brand-primary">
            <User className="h-4 w-4" />
          </div>

          <h3 className="text-lg font-semibold text-ink-primary">
            My Profile
          </h3>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Name
            </p>

            <p className="mt-1 text-sm font-medium text-ink-primary">
              {profile.full_name || '—'}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              College Email
            </p>

            <p className="mt-1 break-all text-sm font-medium text-ink-primary">
              {profile.email}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Register Number
            </p>

            <p className="tabular-data mt-1 text-sm font-medium text-ink-primary">
              {profile.register_number || '—'}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Department
            </p>

            <p className="mt-1 text-sm font-medium text-ink-primary">
              {profile.department || '—'}
            </p>
          </div>
        </div>
      </section>

      {/* Membership */}
      <section className="card p-6">
        <div className="mb-5 flex items-center gap-2.5 border-b border-line pb-3.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-status-available-bg text-brand-primary">
            <CalendarDays className="h-4 w-4" />
          </div>

          <h3 className="text-lg font-semibold text-ink-primary">
            Library Membership
          </h3>
        </div>

        {!membership ? (
          <div className="rounded-card border border-status-reserved-text/20 bg-status-reserved-bg p-4">
            <p className="text-sm font-semibold text-status-reserved-text">
              No library membership assigned
            </p>

            <p className="mt-1 text-sm text-status-reserved-text">
              Your student account has been created, but a
              librarian must assign your library membership
              before you can borrow books.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Member ID
              </p>

              <p className="tabular-data mt-1 text-sm font-semibold text-brand-primary">
                {membership.member_code}
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Membership Type
              </p>

              <p className="mt-1 text-sm font-medium capitalize text-ink-primary">
                {membership.membership_type}
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Borrowing Limit
              </p>

              <p className="tabular-data mt-1 text-sm font-medium text-ink-primary">
                {membership.max_books} books
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Status
              </p>

              <span
                className={`mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  membership.is_active
                    ? 'bg-status-available-bg text-status-available-text'
                    : 'bg-status-maintenance-bg text-status-maintenance-text'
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
    </div>
  );
}
