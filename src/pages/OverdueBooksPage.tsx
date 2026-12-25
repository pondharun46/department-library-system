import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  Clock3,
} from 'lucide-react';

import { Badge } from '@/components/ui/Badge';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';

import { useAuth } from '@/hooks/useAuth';
import {
  calendarDaysBetween,
  getActiveLoans,
  syncOverdueFines,
  utcCalendarDate,
} from '@/services/loans';

import type { LoanWithDetails, RoleId } from '@/types';

const STAFF_ROLES: RoleId[] = ['admin', 'librarian', 'staff'];

function isStaffRole(role: RoleId | undefined): boolean {
  return Boolean(role && STAFF_ROLES.includes(role));
}

function getDaysOverdue(
  dueDate: string
): number {
  const today = utcCalendarDate();
  const due = dueDate.slice(0, 10);

  return Math.max(0, calendarDaysBetween(due, today));
}

function formatDate(
  date: string
): string {
  const parsedDate = date.includes('T')
    ? new Date(date)
    : new Date(`${date}T00:00:00`);

  if (Number.isNaN(parsedDate.getTime())) {
    return '—';
  }

  return parsedDate.toLocaleDateString();
}

export function OverdueBooksPage() {
  const { profile } = useAuth();

  const [loans, setLoans] = useState<LoanWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] =
    useState<string | null>(null);

  async function loadOverdueBooks() {
    try {
      setLoading(true);
      setError(null);

      if (profile && (profile.role === 'admin' || profile.role === 'librarian')) {
        await syncOverdueFines();
      }

      const activeLoans =
        await getActiveLoans();

      setLoans(activeLoans);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load overdue books.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOverdueBooks();
  }, []);

  if (
    profile?.role === 'hod' ||
    profile?.role === 'faculty' ||
    profile?.role === 'student'
  ) {
    return (
      <div className="space-y-6">
        <EmptyState
          icon={AlertCircle}
          title="Access Denied"
          description="You do not have permission to view overdue books."
        />
      </div>
    );
  }

  const overdueLoans = useMemo(() => {
    if (!profile) return [];

    const isStaff = isStaffRole(profile.role);

    return loans
      .filter((loan) => {
        if (!isStaff) {
          const belongsToStudent =
            loan.member?.profile?.id === profile.id;

          if (!belongsToStudent) {
            return false;
          }
        }

        const daysOverdue =
          getDaysOverdue(loan.due_date);

        return (
          loan.status === 'overdue' ||
          daysOverdue > 0
        );
      })
      .sort(
        (a, b) =>
          new Date(a.due_date).getTime() -
          new Date(b.due_date).getTime()
      );
  }, [loans, profile]);

  const totalDaysOverdue = useMemo(
    () =>
      overdueLoans.reduce(
        (total, loan) =>
          total +
          getDaysOverdue(loan.due_date),
        0
      ),
    [overdueLoans]
  );

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner label="Loading overdue books..." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-error-50">
            <Clock3 className="h-5 w-5 text-error-600" />
          </div>

          <div>
            <h2 className="font-serif text-2xl font-semibold text-primary-900">
              Overdue Books
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              View books that have passed their
              return due date.
            </p>
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div
          className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          role="alert"
        >
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary */}
      {!error && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardBody>
              <div className="flex items-center gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-error-50">
                  <BookOpen className="h-5 w-5 text-error-600" />
                </div>

                <div>
                  <p className="text-sm text-gray-500">
                    Overdue Books
                  </p>

                  <p className="mt-1 text-2xl font-semibold text-primary-900">
                    {overdueLoans.length}
                  </p>
                </div>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <div className="flex items-center gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-yellow-50">
                  <CalendarClock className="h-5 w-5 text-yellow-600" />
                </div>

                <div>
                  <p className="text-sm text-gray-500">
                    Total Days Overdue
                  </p>

                  <p className="mt-1 text-2xl font-semibold text-primary-900">
                    {totalDaysOverdue}
                  </p>
                </div>
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Overdue books */}
      <Card>
        <CardHeader
          title={
            isStaffRole(profile?.role)
              ? 'All Overdue Books'
              : 'My Overdue Books'
          }
          subtitle={`${overdueLoans.length} overdue ${
            overdueLoans.length === 1
              ? 'book'
              : 'books'
          }`}
          action={
            <Clock3 className="h-5 w-5 text-gray-400" />
          }
        />

        <CardBody className="p-0">
          {error ? null : overdueLoans.length === 0 ? (
            <EmptyState
              icon={CheckCircleIcon}
              title="No overdue books"
              description={
                isStaffRole(profile?.role)
                  ? 'There are currently no overdue books across the library.'
                  : 'You currently have no overdue books. All your borrowed books are within their due dates.'
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="border-y border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-5 py-3">
                      Book
                    </th>

                    <th className="px-5 py-3">
                      {isStaffRole(profile?.role)
                        ? 'Member'
                        : 'Member ID'}
                    </th>

                    <th className="px-5 py-3">
                      Issued
                    </th>

                    <th className="px-5 py-3">
                      Due Date
                    </th>

                    <th className="px-5 py-3">
                      Days Overdue
                    </th>

                    <th className="px-5 py-3">
                      Status
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {overdueLoans.map((loan) => {
                    const daysOverdue =
                      getDaysOverdue(
                        loan.due_date
                      );

                    return (
                      <tr
                        key={loan.id}
                        className="hover:bg-gray-50"
                      >
                        <td className="px-5 py-4">
                          <div>
                            <p className="font-medium text-primary-900">
                              {loan.book_copy.book.title}
                            </p>

                            {loan.book_copy.book.isbn && (
                              <p className="mt-0.5 text-xs text-gray-500">
                                ISBN:{' '}
                                {
                                  loan.book_copy
                                    .book.isbn
                                }
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="px-5 py-4 font-mono text-xs text-gray-600">
                          {isStaffRole(profile?.role) ? (
                            <div>
                              <p className="font-medium text-primary-900">
                                {loan.member.profile.full_name}
                              </p>
                              <p className="mt-0.5 text-xs text-gray-500">
                                {loan.member.member_code}
                              </p>
                            </div>
                          ) : (
                            loan.member.member_code
                          )}
                        </td>

                        <td className="px-5 py-4 text-gray-600">
                          {formatDate(
                            loan.issued_at
                          )}
                        </td>

                        <td className="px-5 py-4 font-medium text-error-700">
                          {formatDate(
                            loan.due_date
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <span className="font-semibold text-error-700">
                            {daysOverdue}{' '}
                            {daysOverdue === 1
                              ? 'day'
                              : 'days'}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <Badge tone="error">
                            Overdue
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function CheckCircleIcon() {
  return (
    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-50">
      <BookOpen className="h-5 w-5 text-green-600" />
    </div>
  );
}