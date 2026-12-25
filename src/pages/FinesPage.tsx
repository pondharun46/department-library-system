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
      <div>
        <h2 className="font-serif text-2xl font-semibold text-primary-900">
          Fines
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          Track and collect overdue fines from members.
        </p>
      </div>

      <Card>
        <CardHeader title="Fine Records" />

        <CardBody>
          {loading ? (
            <div className="flex justify-center py-12">
              <Spinner />
            </div>
          ) : error ? (
            <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle className="h-5 w-5" />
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
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="px-4 py-3 font-semibold text-gray-700">
                      Fine ID
                    </th>

                    <th className="px-4 py-3 font-semibold text-gray-700">
                      Member
                    </th>

                    <th className="px-4 py-3 font-semibold text-gray-700">
                      Book / Loan
                    </th>

                    <th className="px-4 py-3 font-semibold text-gray-700">
                      Amount
                    </th>

                    <th className="px-4 py-3 font-semibold text-gray-700">
                      Reason
                    </th>

                    <th className="px-4 py-3 font-semibold text-gray-700">
                      Status
                    </th>

                    <th className="px-4 py-3 font-semibold text-gray-700">
                      Created
                    </th>

                    <th className="px-4 py-3 font-semibold text-gray-700">
                      Action
                    </th>
                  </tr>
                </thead>

                <tbody>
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
                        className="border-b border-gray-100"
                      >
                        {/* Fine ID */}
                        <td
                          className="px-4 py-3 font-mono text-xs"
                          title={fine.id}
                        >
                          {readableFineId}
                        </td>

                        {/* Member */}
                        <td
                          className="px-4 py-3 text-xs"
                          title={memberName}
                        >
                          {memberName}
                        </td>

                        {/* Book / Loan */}
                        <td
                          className="px-4 py-3 text-xs"
                          title={bookLoan}
                        >
                          {bookLoan}
                        </td>

                        {/* Fine Amount */}
                        <td className="px-4 py-3 font-medium">
                          ₹{Number(fine.amount).toFixed(2)}
                        </td>

                        {/* Reason */}
                        <td className="px-4 py-3">
                          {fine.reason}
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                              isPaid
                                ? 'bg-green-100 text-green-700'
                                : 'bg-yellow-100 text-yellow-700'
                            }`}
                          >
                            {isPaid ? 'Paid' : fine.status}
                          </span>
                        </td>

                        {/* Created Date */}
                        <td className="px-4 py-3 text-gray-500">
                          {new Date(
                            fine.created_at
                          ).toLocaleDateString()}
                        </td>

                        {/* Action */}
                        <td className="px-4 py-3">
                          {isPaid ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-green-700">
                              <CheckCircle2 className="h-4 w-4" />
                              Paid
                            </span>
                          ) : canCollect && !isLibrarianOwnFine ? (
                            <button
                              type="button"
                              onClick={() => handleMarkAsPaid(fine)}
                              disabled={isPaying}
                              className="inline-flex items-center gap-1.5 rounded-md bg-primary-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50"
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
                            <span className="text-xs text-gray-400">Pending</span>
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