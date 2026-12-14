import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  CalendarClock,
  History,
  RefreshCw,
} from 'lucide-react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';

import { useAuth } from '@/hooks/useAuth';
import { canSelfRenew } from '@/lib/permissions';
import {
  calendarDaysBetween,
  getMyLoanHistory,
  getMyLoans,
  localCalendarDate,
  selfRenewBook,
} from '@/services/loans';
import { getLibrarySettings } from '@/services/settings';

import type { LoanWithDetails } from '@/types';

function formatDate(value: string | null): string {
  if (!value) return '—';

  const parsed = value.includes('T')
    ? new Date(value)
    : new Date(`${value.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(parsed.getTime())) return '—';

  return parsed.toLocaleDateString();
}

/** Overdue is derived from the due date; stored status may lag behind. */
function isOverdue(loan: LoanWithDetails, today: string): boolean {
  return (
    loan.status === 'overdue' ||
    loan.due_date.slice(0, 10) < today
  );
}

export function MyLoansPage() {
  const { profile } = useAuth();

  const [loans, setLoans] = useState<LoanWithDetails[]>([]);
  const [history, setHistory] = useState<LoanWithDetails[]>([]);
  const [maxRenewals, setMaxRenewals] = useState<number | null>(null);
  const [loanDurationDays, setLoanDurationDays] = useState<number | null>(
    null
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [renewingLoanId, setRenewingLoanId] = useState<string | null>(null);

  const today = useMemo(() => localCalendarDate(), []);

  const loadLoans = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [activeLoans, loanHistory, settings] = await Promise.all([
        getMyLoans(),
        getMyLoanHistory(),
        getLibrarySettings(),
      ]);

      setLoans(activeLoans);
      setHistory(loanHistory);
      setMaxRenewals(settings.max_renewals);
      setLoanDurationDays(settings.loan_duration_days);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load your loans.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLoans();
  }, [loadLoans]);

  const isRenewalLimitReached = useCallback(
    (loan: LoanWithDetails): boolean =>
      maxRenewals !== null && loan.renewal_count >= maxRenewals,
    [maxRenewals]
  );

  /** Mirrors the server-side self_renew_book due-date computation. */
  const proposedDueDate = useCallback(
    (loan: LoanWithDetails): string | null => {
      if (loanDurationDays === null) return null;

      const dueDate = loan.due_date.slice(0, 10);
      const anchor = dueDate > today ? dueDate : today;
      const proposed = new Date(`${anchor}T00:00:00`);
      proposed.setDate(proposed.getDate() + loanDurationDays);

      const year = proposed.getFullYear();
      const month = String(proposed.getMonth() + 1).padStart(2, '0');
      const day = String(proposed.getDate()).padStart(2, '0');

      return `${year}-${month}-${day}`;
    },
    [loanDurationDays, today]
  );

  const handleRenew = useCallback(
    async (loan: LoanWithDetails) => {
      if (isRenewalLimitReached(loan)) {
        setError(
          `This loan has reached the maximum renewal limit (${loan.renewal_count} of ${maxRenewals} renewals used) and cannot be renewed again.`
        );
        return;
      }

      const proposed = proposedDueDate(loan);
      const confirmed = window.confirm(
        proposed
          ? `Renew "${loan.book_copy.book.title}"? Your new due date will be ${formatDate(proposed)}.`
          : `Renew "${loan.book_copy.book.title}"?`
      );

      if (!confirmed) return;

      try {
        setRenewingLoanId(loan.id);
        setError(null);
        setSuccessMessage(null);

        const result = await selfRenewBook(loan.id);

        setLoans((current) =>
          current.map((item) =>
            item.id !== loan.id
              ? item
              : {
                  ...item,
                  due_date: result.new_due_date,
                  renewal_count: result.renewal_count,
                  updated_at: new Date().toISOString(),
                }
          )
        );

        if (typeof result.max_renewals === 'number') {
          setMaxRenewals(result.max_renewals);
        }

        setSuccessMessage(
          result.new_due_date
            ? `"${loan.book_copy.book.title}" renewed. New due date: ${formatDate(result.new_due_date)}.`
            : `"${loan.book_copy.book.title}" renewed successfully.`
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to renew this book.'
        );
      } finally {
        setRenewingLoanId(null);
      }
    },
    [isRenewalLimitReached, maxRenewals, proposedDueDate]
  );

  const canRenew = profile ? canSelfRenew(profile.role) : false;
  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner label="Loading your loans..." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-primary-900">
          My Loans
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          Books currently issued to you, their due dates, and renewal
          options.
        </p>
      </div>

      {error && (
        <div
          className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          role="alert"
        >
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          {successMessage}
        </div>
      )}

      <Card>
        <CardHeader
          title="Currently Issued"
          subtitle={`${loans.length} active ${loans.length === 1 ? 'loan' : 'loans'}`}
          action={<BookMarked className="h-5 w-5 text-gray-400" />}
        />

        <CardBody className="p-0">
          {loans.length === 0 ? (
            <EmptyState
              icon={BookMarked}
              title="No books issued"
              description="You do not currently have any books on loan. Visit the Books page to find something to read."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-y border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-5 py-3">Book</th>
                    <th className="px-5 py-3">Issued</th>
                    <th className="px-5 py-3">Due Date</th>
                    <th className="px-5 py-3">Renewals</th>
                    <th className="px-5 py-3">Status</th>
                    {canRenew && <th className="px-5 py-3">Action</th>}
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {loans.map((loan) => {
                    const book = loan.book_copy.book;
                    const dueDate = loan.due_date.slice(0, 10);
                    const overdue = isOverdue(loan, today);
                    const days = calendarDaysBetween(today, dueDate);
                    const limitReached = isRenewalLimitReached(loan);

                    return (
                      <tr key={loan.id} className="hover:bg-gray-50">
                        <td className="px-5 py-4">
                          <p className="font-medium text-primary-900">
                            {book.title}
                          </p>
                          {book.subtitle && (
                            <p className="mt-0.5 text-xs text-gray-500">
                              {book.subtitle}
                            </p>
                          )}
                          <p className="mt-0.5 text-xs text-gray-500">
                            {loan.book_copy.accession_number}
                            {book.isbn ? ` � ISBN ${book.isbn}` : ''}
                          </p>
                        </td>

                        <td className="px-5 py-4 text-gray-600">
                          {formatDate(loan.issued_at)}
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={overdue ? 'font-medium text-error-700' : 'text-gray-600'}
                          >
                            {formatDate(loan.due_date)}
                          </span>
                          <p className="mt-0.5 text-xs text-gray-500">
                            {overdue
                              ? `${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} overdue`
                              : days === 0
                                ? 'Due today'
                                : `${days} ${days === 1 ? 'day' : 'days'} remaining`}
                          </p>
                        </td>

                        <td className="px-5 py-4 text-gray-600">
                          {loan.renewal_count}
                          {maxRenewals !== null ? ` / ${maxRenewals}` : ''}
                          {limitReached && (
                            <span className="block text-xs text-error-600">
                              Limit reached
                            </span>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          {overdue ? (
                            <Badge tone="error">Overdue</Badge>
                          ) : (
                            <Badge tone="success">Active</Badge>
                          )}
                        </td>

                        {canRenew && (
                          <td className="px-5 py-4">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              loading={renewingLoanId === loan.id}
                              disabled={limitReached || renewingLoanId !== null}
                              onClick={() => void handleRenew(loan)}
                            >
                              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                              Renew
                            </Button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Loan History"
          subtitle="Returned and lost books"
          action={<History className="h-5 w-5 text-gray-400" />}
        />

        <CardBody className="p-0">
          {history.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No loan history yet"
              description="Books you return will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-y border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-5 py-3">Book</th>
                    <th className="px-5 py-3">Issued</th>
                    <th className="px-5 py-3">Due Date</th>
                    <th className="px-5 py-3">Returned</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {history.map((loan) => (
                    <tr key={loan.id} className="hover:bg-gray-50">
                      <td className="px-5 py-4">
                        <p className="font-medium text-primary-900">
                          {loan.book_copy.book.title}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-500">
                          {loan.book_copy.accession_number}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-gray-600">
                        {formatDate(loan.issued_at)}
                      </td>
                      <td className="px-5 py-4 text-gray-600">
                        {formatDate(loan.due_date)}
                      </td>
                      <td className="px-5 py-4 text-gray-600">
                        {formatDate(loan.returned_at)}
                      </td>
                      <td className="px-5 py-4">
                        {loan.status === 'lost' ? (
                          <Badge tone="error">Lost</Badge>
                        ) : (
                          <Badge tone="neutral">Returned</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
