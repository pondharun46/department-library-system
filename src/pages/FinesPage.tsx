import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  getFines,
  markFineAsPaid,
  type Fine,
} from '@/services/fines';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { canManageFines } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { syncOverdueFines } from '@/services/loans';

/**
 * Converts an internal UUID into a shorter readable reference.
 *
 * Example:
 * UUID  -> FINE-0D687266
 *
 * The original UUID is still preserved in the database.
 */
const formatReferenceId = (
  id: string | null | undefined,
  prefix: string
): string => {
  if (!id) {
    return '—';
  }

  return `${prefix}-${id.slice(0, 8).toUpperCase()}`;
};

function memberDisplay(fine: Fine): string {
  const member = fine.member;
  if (!member) return '—';

  const profile = member.profile;
  const name = profile?.full_name?.trim();
  const email = profile?.email?.trim();
  const memberCode = member.member_code?.trim();

  if (name) {
    return memberCode ? `${name} · ${memberCode}` : name;
  }

  if (email) return email;
  if (memberCode) return memberCode;
  return '—';
}

function bookLoanDisplay(fine: Fine): string {
  const loan = fine.loan;
  if (!loan) return '—';

  const bookCopy = loan.book_copy;
  const title = bookCopy?.book?.title;
  const accession = bookCopy?.accession_number;
  const dueDate = loan.due_date
    ? new Date(loan.due_date).toLocaleDateString()
    : null;

  const parts: string[] = [];
  if (title) parts.push(title);
  if (accession) parts.push(`Accession: ${accession}`);
  if (dueDate) parts.push(`Due: ${dueDate}`);

  return parts.length > 0 ? parts.join(' · ') : '—';
}

export function FinesPage() {
  const { profile } = useAuth();
  const canManage = profile
    ? canManageFines(profile.role) || profile.role === 'staff'
    : false;
  const canCollect = profile ? canManageFines(profile.role) : false;
  const [fines, setFines] = useState<Fine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payingFineId, setPayingFineId] = useState<string | null>(null);

  async function loadFines() {
    try {
      setLoading(true);
      setError(null);

      if (
        profile &&
        (profile.role === 'admin' ||
          profile.role === 'librarian' ||
          profile.role === 'staff')
      ) {
        await syncOverdueFines();
      }

      const data = await getFines();
      if (canManage) {
        setFines(data);
      } else {
        const userId = profile?.id;
        let memberId: string | null = null;
        if (userId) {
          const { data: memberData } = await supabase
            .from('members')
            .select('id')
            .eq('profile_id', userId)
            .maybeSingle();
          memberId = memberData?.id ?? null;
        }
        setFines(memberId ? data.filter((f) => f.member_id === memberId) : []);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load fines.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleMarkAsPaid(fine: Fine) {
    if (fine.status === 'paid') {
      return;
    }

    if (profile?.role === 'staff') {
      return;
    }

    // Librarians cannot mark their own fine as paid.
    if (
      profile?.role === 'librarian' &&
      fine.member?.profile?.id === profile?.id
    ) {
      return;
    }

    const confirmed = window.confirm(
      `Mark this fine of ₹${Number(fine.amount).toFixed(2)} as paid?`
    );

    if (!confirmed) {
      return;
    }

    try {
      setPayingFineId(fine.id);
      setError(null);

      await markFineAsPaid(fine.id);

      const now = new Date().toISOString();

      setFines((currentFines) =>
        currentFines.map((item) =>
          item.id === fine.id
            ? {
                ...item,
                status: 'paid',
                paid_at: now,
                updated_at: now,
              }
            : item
        )
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to mark fine as paid.'
      );
    } finally {
      setPayingFineId(null);
    }
  }

  useEffect(() => {
    loadFines();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink-primary sm:text-3xl">
            Fines
          </h2>

          <p className="mt-1 text-sm text-ink-secondary">
            Track and collect overdue fines from members.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Fine Records"
          subtitle={`${fines.length} fine record${fines.length === 1 ? '' : 's'}`}
        />

        <CardBody className="p-0">
          {loading ? (
            <div className="flex justify-center py-12">
              <Spinner />
            </div>
          ) : error ? (
            <div className="m-5 flex items-center gap-3 rounded-card border border-status-overdue-text/25 bg-status-overdue-bg p-4 text-sm text-status-overdue-text">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : fines.length === 0 ? (
            <EmptyState
              icon={AlertCircle}
              title="No fines found"
              description="There are currently no fine records in the system."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="sticky top-0 z-10 border-y border-line bg-surface-workspace text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">
                      Fine ID
                    </th>

                    <th className="px-4 py-3">
                      Member
                    </th>

                    <th className="px-4 py-3">
                      Book / Loan
                    </th>

                    <th className="px-4 py-3">
                      Amount
                    </th>

                    <th className="px-4 py-3">
                      Reason
                    </th>

                    <th className="px-4 py-3">
                      Status
                    </th>

                    <th className="px-4 py-3">
                      Created
                    </th>

                    <th className="px-4 py-3 text-right">
                      Action
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line bg-surface-elevated">
                  {fines.map((fine) => {
                    const isPaid = fine.status === 'paid';
                    const isPaying = payingFineId === fine.id;

                    // Librarians cannot mark their own fine as paid.
                    const isOwnFine =
                      fine.member?.profile?.id === profile?.id;
                    const isLibrarianOwnFine =
                      profile?.role === 'librarian' && isOwnFine;

                    const readableFineId = formatReferenceId(
                      fine.id,
                      'FINE'
                    );

                    const memberName = memberDisplay(fine);
                    const bookLoan = bookLoanDisplay(fine);

                    return (
                      <tr
                        key={fine.id}
                        className="transition-surface hover:bg-surface-card"
                      >
                        {/* Fine ID */}
                        <td
                          className="tabular-data px-4 py-3.5 font-mono text-xs text-ink-secondary"
                          title={fine.id}
                        >
                          {readableFineId}
                        </td>

                        {/* Member */}
                        <td
                          className="px-4 py-3.5 text-xs font-medium text-ink-primary"
                          title={memberName}
                        >
                          {memberName}
                        </td>

                        {/* Book / Loan */}
                        <td
                          className="px-4 py-3.5 text-xs text-ink-secondary"
                          title={bookLoan}
                        >
                          {bookLoan}
                        </td>

                        {/* Fine Amount */}
                        <td className="tabular-data px-4 py-3.5 font-semibold text-ink-primary">
                          ₹{Number(fine.amount).toFixed(2)}
                        </td>

                        {/* Reason */}
                        <td className="px-4 py-3.5 text-ink-secondary">
                          {fine.reason}
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              isPaid
                                ? 'bg-status-available-bg text-status-available-text'
                                : 'bg-status-reserved-bg text-status-reserved-text'
                            }`}
                          >
                            {isPaid ? 'Paid' : fine.status}
                          </span>
                        </td>

                        {/* Created Date */}
                        <td className="tabular-data px-4 py-3.5 text-xs text-ink-secondary">
                          {new Date(
                            fine.created_at
                          ).toLocaleDateString()}
                        </td>

                        {/* Action */}
                        <td className="px-4 py-3.5 text-right">
                          {isPaid ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-available-text">
                              <CheckCircle2 className="h-4 w-4" />
                              Paid
                            </span>
                          ) : canCollect && !isLibrarianOwnFine ? (
                            <button
                              type="button"
                              onClick={() => handleMarkAsPaid(fine)}
                              disabled={isPaying}
                              className="transition-press inline-flex items-center gap-1.5 min-h-[44px] rounded-lg bg-brand-primary px-3 py-1.5 text-xs font-semibold text-sidebar-text hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isPaying ? (
                                <>
                                  <Spinner />
                                  Processing...
                                </>
                              ) : (
                                <>
                                  <CreditCard className="h-4 w-4" />
                                  Mark as Paid
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-ink-secondary">Pending</span>
                          )}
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