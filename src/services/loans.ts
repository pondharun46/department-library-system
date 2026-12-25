import { supabase } from '@/lib/supabase';
import { createAuditLog } from '@/services/auditLogs';
import { getLibrarySettings } from '@/services/settings';
import type {
  Book,
  BookCopy,
  LoanWithDetails,
  Member,
  Profile,
} from '@/types';

interface LoanQueryRow {
  id: string;
  member_id: string;
  book_copy_id: string;
  issued_by: string;
  issued_at: string;
  due_date: string;
  returned_at: string | null;
  returned_to: string | null;
  status: LoanWithDetails['status'];
  renewal_count: number;
  created_at: string;
  updated_at: string;
  member:
    | (Member & { profile: Profile | Profile[] | null })
    | Array<Member & { profile: Profile | Profile[] | null }>
    | null;
  book_copy:
    | (BookCopy & { book: Book | Book[] | null })
    | Array<BookCopy & { book: Book | Book[] | null }>
    | null;
}

function unwrapRelation<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

function normalizeReservationErrorMessage(message: string): string | null {
  if (message.includes('reserved for another member')) {
    return 'This copy is held for another member with an active reservation. Issuing it to someone else is allowed, but please notify the reserver.';
  }
  if (
    message.includes('already has an active reservation') ||
    message.includes('already have an active reservation')
  ) {
    return 'This member already has an active reservation for this book.';
  }
  if (message.includes('active loan for this book')) {
    return 'This member already has this book on loan.';
  }
  if (message.includes('only pending reservations')) {
    return 'Only pending reservations can be changed.';
  }
  return null;
}

function normalizeLoanError(error: unknown, fallback: string): Error {
  const details =
    typeof error === 'object' && error !== null
      ? (error as Record<string, unknown>)
      : {};

  const message =
    typeof details.message === 'string'
      ? details.message.toLowerCase()
      : '';

  const code =
    typeof details.code === 'string'
      ? details.code
      : '';

  const reservationMessage =
    normalizeReservationErrorMessage(message);

  if (reservationMessage) {
    return new Error(reservationMessage);
  }

  if (
    message.includes('not authenticated') ||
    message.includes('unauthorized') ||
    code === '42501'
  ) {
    return new Error(
      'You do not have permission to process circulation transactions.'
    );
  }

  if (message.includes('member not found')) {
    return new Error('The selected member was not found.');
  }

  if (message.includes('inactive') || message.includes('expired')) {
    return new Error('This member is not eligible to borrow books.');
  }

  if (message.includes('borrowing limit')) {
    return new Error('This member has reached their borrowing limit.');
  }

  if (message.includes('copy not found')) {
    return new Error('The selected book copy was not found.');
  }

  if (message.includes('not available')) {
    return new Error(
      'That book copy is no longer available. Refresh and choose another copy.'
    );
  }

  if (message.includes('loan not found')) {
    return new Error(
      'The selected loan was not found. Refresh the active loans list.'
    );
  }

  if (
    message.includes('already closed') ||
    message.includes('already returned')
  ) {
    return new Error(
      'This loan has already been closed. Refresh the active loans list.'
    );
  }

  if (message.includes('maximum renewal limit reached')) {
    return new Error(
      'This loan has reached the maximum renewal limit and cannot be renewed again.'
    );
  }

  if (message.includes('only renew your own loans')) {
    return new Error('You can only renew your own loans.');
  }

  if (message.includes('no active library membership')) {
    return new Error(
      'You do not have an active library membership. Please contact the librarian.'
    );
  }

  if (message.includes('only active loans can be renewed')) {
    return new Error(
      'Only active loans can be renewed. This loan may already be closed.'
    );
  }

  if (code === '23505' || message.includes('duplicate key')) {
    if (message.includes('accession')) {
      return new Error('That accession number is already in use.');
    }
    if (message.includes('barcode')) {
      return new Error('That barcode is already in use.');
    }
  }

  if (message.includes('replacement resolution cannot have a charge')) {
    return new Error(
      'Replacement resolution cannot have a charge. Choose Charge or remove the amount.'
    );
  }

  if (message.includes('copy is not issued')) {
    return new Error(
      'This copy is no longer marked as issued. Refresh the active loans list.'
    );
  }

  if (message.includes('due date')) {
    return new Error('Due date must be today or a future date.');
  }

  if (
    message.includes('resolution') ||
    message.includes('replace or charge')
  ) {
    return new Error(
      'Major damage or lost books require a resolution: Replace or Charge.'
    );
  }

  if (
    message.includes('failed to fetch') ||
    message.includes('network')
  ) {
    return new Error(
      'Unable to reach the circulation database. Check your connection and try again.'
    );
  }

  return new Error(
  typeof details.message === 'string'
    ? details.message
    : fallback
);
}

export function utcCalendarDate(): string {
  const today = new Date();

  return `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(today.getUTCDate()).padStart(2, '0')}`;
}

export function localCalendarDate(): string {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(today.getDate()).padStart(2, '0')}`;
}

let overdueSyncPromise: Promise<void> | null = null;

export async function syncOverdueFines(): Promise<void> {
  if (overdueSyncPromise) {
    return overdueSyncPromise;
  }

  overdueSyncPromise = (async () => {
    try {
      const settings = await getLibrarySettings();
      const finePerDay = Number(settings.fine_per_day ?? 0);
      const maxFine = Number(settings.max_fine ?? 0);
      const gracePeriod = Number(
        (settings as unknown as Record<string, unknown>).grace_period ?? 0
      );

      if (finePerDay <= 0 || maxFine <= 0) {
        return;
      }

      const today = localCalendarDate();

      const { data: activeLoans, error: loansError } = await supabase
        .from('loans')
        .select('*')
        .is('returned_at', null)
        .in('status', ['active', 'overdue']);

      if (loansError || !activeLoans) {
        return;
      }

      for (const loan of activeLoans) {
        const dueDate = loan.due_date.slice(0, 10);
        const daysOverdue = calendarDaysBetween(dueDate, today);

        if (daysOverdue > gracePeriod) {
          const effectiveDays = daysOverdue - gracePeriod;
          const amount = Math.min(effectiveDays * finePerDay, maxFine);

          if (amount > 0) {
            const { data: existingFines } = await supabase
              .from('fines')
              .select('*')
              .eq('loan_id', loan.id)
              .eq('status', 'pending');

            if (existingFines && existingFines.length > 0) {
              const primaryFine = existingFines[0];
              await supabase
                .from('fines')
                .update({
                  amount,
                  reason: `Overdue fine - ${daysOverdue} days overdue`,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', primaryFine.id);

              if (existingFines.length > 1) {
                const duplicateIds = existingFines.slice(1).map((f) => f.id);
                await supabase
                  .from('fines')
                  .delete()
                  .in('id', duplicateIds);
              }
            } else {
              await supabase
                .from('fines')
                .insert({
                  loan_id: loan.id,
                  member_id: loan.member_id,
                  amount,
                  reason: `Overdue fine - ${daysOverdue} days overdue`,
                  status: 'pending',
                });
            }
          }
        }
      }
    } catch (err) {
      console.error('Failed to sync overdue fines:', err);
    } finally {
      overdueSyncPromise = null;
    }
  })();

  return overdueSyncPromise;
}

/** Difference in calendar days, independent of local UTC offset and DST. */
export function calendarDaysBetween(
  fromDate: string,
  toDate: string,
): number {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(fromDate) || !datePattern.test(toDate)) return 0;

  const toUtcDay = (value: string) => {
    const [year, month, day] = value.split('-').map(Number);
    return Date.UTC(year, month - 1, day) / 86_400_000;
  };

  return toUtcDay(toDate) - toUtcDay(fromDate);
}

function validateDueDate(dueDate: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    throw new Error('Choose a valid due date.');
  }

  const [year, month, day] = dueDate.split('-').map(Number);

  const calendarDate = new Date(
    Date.UTC(year, month - 1, day)
  );

  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    throw new Error('Choose a valid due date.');
  }

  if (dueDate < utcCalendarDate()) {
    throw new Error(
      'Due date must be today or a future date.'
    );
  }
}

/**
 * Converts a database loan row into the application's LoanWithDetails shape.
 *
 * Returns null when a related record is not visible to the current user's
 * RLS scope. This is important for restricted roles such as HOD, where a
 * loan may exist but its related member/profile may not be visible.
 */
function mapLoanRow(
  row: LoanQueryRow
): LoanWithDetails | null {
  const member = unwrapRelation(row.member);
  const bookCopy = unwrapRelation(row.book_copy);

  const profile = member
    ? unwrapRelation(member.profile)
    : null;

  const book = bookCopy
    ? unwrapRelation(bookCopy.book)
    : null;

  if (!member || !profile || !bookCopy || !book) {
    return null;
  }

  return {
    id: row.id,
    member_id: row.member_id,
    book_copy_id: row.book_copy_id,
    issued_by: row.issued_by,
    issued_at: row.issued_at,
    due_date: row.due_date,
    returned_at: row.returned_at,
    returned_to: row.returned_to,
    status: row.status,
    renewal_count: row.renewal_count,
    created_at: row.created_at,
    updated_at: row.updated_at,
    member: {
      ...member,
      profile,
    },
    book_copy: {
      ...bookCopy,
      book,
    },
  };
}

function mapVisibleLoans(
  rows: LoanQueryRow[]
): LoanWithDetails[] {
  return rows
    .map(mapLoanRow)
    .filter(
      (loan): loan is LoanWithDetails =>
        loan !== null
    );
}

export async function getActiveLoans(): Promise<LoanWithDetails[]> {
  const { data, error } = await supabase
    .from('loans')
    .select(
      '*, member:members(*, profile:profiles(*)), book_copy:book_copies!loans_book_copy_id_fkey(*, book:books(*))'
    )
    .in('status', ['active', 'overdue'])
    .order('issued_at', { ascending: false });

  if (error) {
    throw normalizeLoanError(
      error,
      'Unable to load active loans.'
    );
  }

  return mapVisibleLoans(
    (data ?? []) as unknown as LoanQueryRow[]
  );
}

export async function getLoanHistory(): Promise<LoanWithDetails[]> {
  const { data, error } = await supabase
    .from('loans')
    .select(
      '*, member:members(*, profile:profiles(*)), book_copy:book_copies!loans_book_copy_id_fkey(*, book:books(*))'
    )
    .in('status', ['returned', 'lost'])
    .order('returned_at', { ascending: false })
    .limit(100);

  if (error) {
    throw normalizeLoanError(
      error,
      'Unable to load loan history.'
    );
  }

  return mapVisibleLoans(
    (data ?? []) as unknown as LoanQueryRow[]
  );
}

const LOAN_DETAILS_SELECT =
  '*, member:members(*, profile:profiles(*)), book_copy:book_copies!loans_book_copy_id_fkey(*, book:books(*))';

/**
 * Resolves the caller's own membership id from the authenticated
 * session. The member id is derived server-side identity only
 * (members.profile_id = auth.uid()) -- never accepted from the client
 * or URL -- and RLS scopes the loans query to the same rows.
 */
async function getOwnMemberId(): Promise<string> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new Error('You must be signed in to view your loans.');
  }

  const { data, error } = await supabase
    .from('members')
    .select('id')
    .eq('profile_id', user.id)
    .maybeSingle();

  if (error) {
    throw normalizeLoanError(error, 'Unable to load your membership.');
  }

  if (!data) {
    throw new Error(
      'No library membership is linked to your account. Please contact the librarian.'
    );
  }

  return (data as { id: string }).id;
}

/** The signed-in member's currently issued books (active + overdue). */
export async function getMyLoans(): Promise<LoanWithDetails[]> {
  const memberId = await getOwnMemberId();

  const { data, error } = await supabase
    .from('loans')
    .select(LOAN_DETAILS_SELECT)
    .eq('member_id', memberId)
    .in('status', ['active', 'overdue'])
    .order('due_date', { ascending: true });

  if (error) {
    throw normalizeLoanError(error, 'Unable to load your loans.');
  }

  return mapVisibleLoans((data ?? []) as unknown as LoanQueryRow[]);
}

/** The signed-in member's returned/lost loan history (most recent first). */
export async function getMyLoanHistory(): Promise<LoanWithDetails[]> {
  const memberId = await getOwnMemberId();

  const { data, error } = await supabase
    .from('loans')
    .select(LOAN_DETAILS_SELECT)
    .eq('member_id', memberId)
    .in('status', ['returned', 'lost'])
    .order('returned_at', { ascending: false })
    .limit(50);

  if (error) {
    throw normalizeLoanError(error, 'Unable to load your loan history.');
  }

  return mapVisibleLoans((data ?? []) as unknown as LoanQueryRow[]);
}

export interface SelfRenewResult {
  renewal_count: number;
  max_renewals: number;
  /** Server-computed new due date (YYYY-MM-DD). */
  new_due_date: string;
}

/**
 * Renews one of the caller's own loans via the self_renew_book RPC.
 * The new due date is computed server-side (current due date or today,
 * whichever is later, plus library_settings.loan_duration_days); the
 * client never supplies a date. Ownership and the renewal limit are
 * enforced in the RPC, not just in the UI.
 */
export async function selfRenewBook(
  loanId: string
): Promise<SelfRenewResult> {
  const { data, error } = await supabase.rpc('self_renew_book', {
    p_loan_id: loanId,
  });

  if (error) {
    throw normalizeLoanError(error, 'Unable to renew this book.');
  }

  const result = (data ?? {}) as Record<string, unknown>;

  const summary: SelfRenewResult = {
    renewal_count:
      typeof result.renewal_count === 'number' ? result.renewal_count : 0,
    max_renewals:
      typeof result.max_renewals === 'number' ? result.max_renewals : 0,
    new_due_date:
      typeof result.new_due_date === 'string'
        ? result.new_due_date.slice(0, 10)
        : '',
  };

  await createAuditLog({
    action: 'self_renew_book',
    entity_type: 'loan',
    entity_id: loanId,
    details: {
      new_due_date: summary.new_due_date || null,
      renewal_count: summary.renewal_count,
      max_renewals: summary.max_renewals,
    },
  });

  return summary;
}

export async function issueBook(
  memberId: string,
  bookCopyId: string,
  dueDate: string
) {
  validateDueDate(dueDate);

  const { data, error } = await supabase.rpc(
    'issue_book',
    {
      p_member_id: memberId,
      p_book_copy_id: bookCopyId,
      p_due_date: dueDate,
    }
  );

  if (error) {
    throw normalizeLoanError(
      error,
      'Unable to issue the book.'
    );
  }

  await createAuditLog({
    action: 'issue_book',
    entity_type: 'loan',
    entity_id: (data as { id?: string })?.id ?? null,
    details: { member_id: memberId, book_copy_id: bookCopyId, due_date: dueDate },
  });

  const fulfilledReservationId =
    data && typeof data === 'object'
      ? (data as Record<string, unknown>).fulfilled_reservation_id
      : null;

  if (typeof fulfilledReservationId === 'string' && fulfilledReservationId) {
    await createAuditLog({
      action: 'fulfill_reservation',
      entity_type: 'reservation',
      entity_id: fulfilledReservationId,
      details: {
        loan_id: (data as { id?: string })?.id ?? null,
        book_copy_id: bookCopyId,
      },
    });
  }

  return data;
}

export async function renewBook(
  loanId: string,
  newDueDate: string
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDueDate)) {
    throw new Error('Choose a valid new due date.');
  }

  const { data, error } = await supabase.rpc(
    'renew_book',
    {
      p_loan_id: loanId,
      p_new_due_date: newDueDate,
    }
  );

  if (error) {
    throw normalizeLoanError(error, 'Failed to renew book.');
  }

  await createAuditLog({
    action: 'renew_book',
    entity_type: 'loan',
    entity_id: loanId,
    details: { new_due_date: newDueDate },
  });

  return data;
}

export async function returnBook(
  loanId: string
) {
  const { error } = await supabase.rpc(
    'return_book',
    {
      p_loan_id: loanId,
    }
  );

  if (error) {
    throw normalizeLoanError(
      error,
      'Unable to return the book.'
    );
  }

  await createAuditLog({
    action: 'return_book',
    entity_type: 'loan',
    entity_id: loanId,
    details: { condition: 'good' },
  });

  return true;
}

export async function returnBookWithCondition(
  loanId: string,
  condition:
    | 'good'
    | 'minor_damage'
    | 'major_damage'
    | 'lost',
  resolution?: 'replace' | 'charge',
  librarianCharge?: number
) {
  // Major damage and lost require a resolution.
  if (
    (condition === 'major_damage' || condition === 'lost') &&
    !resolution
  ) {
    throw new Error(
      'Please choose Replace or Charge for major damage or lost books.'
    );
  }

  // Minor damage requires a librarian-defined amount.
  if (
    condition === 'minor_damage' &&
    (librarianCharge === undefined || librarianCharge <= 0)
  ) {
    throw new Error(
      'Please enter the amount decided by the librarian.'
    );
  }

  // Major damage / Lost require an amount only when
  // Charge Student is selected.
  if (
    (condition === 'major_damage' || condition === 'lost') &&
    resolution === 'charge' &&
    (librarianCharge === undefined || librarianCharge <= 0)
  ) {
    throw new Error(
      'Please enter the amount decided by the librarian.'
    );
  }

  // Send the librarian's amount only when a charge applies.
  const chargeAmount =
    condition === 'minor_damage' ||
    resolution === 'charge'
      ? librarianCharge
      : undefined;

  const { data, error } = await supabase.rpc(
    'return_book_with_condition',
    {
      p_loan_id: loanId,
      p_returned_to: null,
      p_condition: condition,
      p_resolution: resolution ?? null,
      p_charge_amount: chargeAmount ?? null,
    }
  );

  if (error) {
    throw normalizeLoanError(
      error,
      'Unable to process the book return.'
    );
  }

  try {
    const { data: pendingFines } = await supabase
      .from('fines')
      .select('*')
      .eq('loan_id', loanId)
      .eq('status', 'pending')
      .order('created_at', { ascending: true });

    if (pendingFines && pendingFines.length > 1) {
      const duplicates = pendingFines.slice(0, -1).map((f) => f.id);
      await supabase
        .from('fines')
        .delete()
        .in('id', duplicates);
    }
  } catch (cleanupErr) {
    console.error('Error cleaning up duplicate fines after return:', cleanupErr);
  }

  await createAuditLog({
    action: 'return_book_with_condition',
    entity_type: 'loan',
    entity_id: loanId,
    details: { condition, resolution, charge_amount: chargeAmount },
  });

  const resultRecord =
    data && typeof data === 'object'
      ? (data as Record<string, unknown>)
      : null;
  const notifiedReservationId =
    resultRecord?.notified_reservation_id;

  if (
    typeof notifiedReservationId === 'string' &&
    notifiedReservationId
  ) {
    void createAuditLog({
      action: 'notify_reservation_available',
      entity_type: 'reservation',
      entity_id: notifiedReservationId,
      details: {
        loan_id: loanId,
        book_id: resultRecord?.notified_book_id ?? null,
        held_copy_id: resultRecord?.held_copy_id ?? null,
        expires_at: resultRecord?.reservation_expires_at ?? null,
      },
    });
  }

  return data;
}
