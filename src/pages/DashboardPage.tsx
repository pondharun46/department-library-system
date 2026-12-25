import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileText,
  FlaskConical,
  IndianRupee,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';

import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { formatRelativeTime } from '@/utils';
import { canAccessView, getAllowedViews, getRoleLabel } from '@/lib/permissions';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { calendarDaysBetween, getMyLoans, utcCalendarDate } from '@/services/loans';

import {
  getBooks,
  getLabManuals,
  getLoanHistory,
  getActiveLoans,
  getMembers,
  getReports,
} from '@/services';
import { getMyReservations } from '@/services/reservations';
import { getLibrarySettings } from '@/services/settings';

import type {
  BookWithDetails,
  LoanWithDetails,
  ProfileWithMember,
  Reservation,
  ViewId,
} from '@/types';
import type { Fine } from '@/services/fines';
import type { LabManual } from '@/services/labManuals';
import type { Report } from '@/types';

type Tone =
  | 'primary'
  | 'success'
  | 'accent'
  | 'error'
  | 'warning';

interface DashboardPageProps {
  onNavigate: (view: ViewId) => void;
}

interface DashboardAudit {
  id: string;
  action: string | null;
  entity_type: string | null;
  created_at: string;
}

interface DashboardFine extends Fine {
  fine_amount?: number | string | null;
  balance?: number | string | null;
  outstanding_amount?: number | string | null;
  total_amount?: number | string | null;
}

interface DashboardData {
  books: number;
  labManuals: number;
  reports: number;
  members: number;

  issued: number;
  overdue: number;

  reservations: number;
  pendingReservations: number;

  fines: number;
  fineAmount: number;

  available: number;
  totalCopies: number;

  returned: number;

  issuedLastSixMonths: number[];
  returnedLastSixMonths: number[];

  mostBorrowed: {
    title: string;
    count: number;
  }[];

  upcomingReturns: {
    title: string;
    member: string;
    dueDate: string;
    daysLeft: number;
  }[];

  attention: {
    type: string;
    title: string;
    detail: string;
    tone: Tone;
    target?: ViewId;
  }[];

  recentActivity: {
    id: string;
    type: string;
    title: string;
    detail: string;
    timestamp: string;
    tone: Tone;
  }[];

  newMembersThisMonth: number;
  activeBorrowers: number;
  neverBorrowed: number;

  newReportsThisMonth: number;
  newManualsThisMonth: number;

  myActiveLoansCount: number;
  myReservationsCount: number;
  myPendingReservationsCount: number;
  myFinesCount: number;
  myFineAmount: number;
  facultyBorrowLimit: number;
  staffAttention: {
    type: string;
    title: string;
    detail: string;
    tone: Tone;
    target?: ViewId;
  }[];
}

const emptyData: DashboardData = {
  books: 0,
  labManuals: 0,
  reports: 0,
  members: 0,

  issued: 0,
  overdue: 0,

  reservations: 0,
  pendingReservations: 0,

  fines: 0,
  fineAmount: 0,

  available: 0,
  totalCopies: 0,

  returned: 0,

  issuedLastSixMonths: [0, 0, 0, 0, 0, 0],
  returnedLastSixMonths: [0, 0, 0, 0, 0, 0],

  mostBorrowed: [],
  upcomingReturns: [],
  attention: [],
  recentActivity: [],

  newMembersThisMonth: 0,
  activeBorrowers: 0,
  neverBorrowed: 0,

  newReportsThisMonth: 0,
  newManualsThisMonth: 0,

  myActiveLoansCount: 0,
  myReservationsCount: 0,
  myPendingReservationsCount: 0,
  myFinesCount: 0,
  myFineAmount: 0,
  facultyBorrowLimit: 10,
  staffAttention: [],
};

function getGreeting() {
  const hour = new Date().getHours();

  if (hour < 12) {
    return 'Good morning';
  }

  if (hour < 18) {
    return 'Good afternoon';
  }

  return 'Good evening';
}

function getFirstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(
    date.getMonth() + 1,
  ).padStart(2, '0')}`;
}

function monthLabels() {
  const result: string[] = [];
  const now = new Date();

  for (let i = 5; i >= 0; i -= 1) {
    const date = new Date(
      now.getFullYear(),
      now.getMonth() - i,
      1,
    );

    result.push(
      date.toLocaleString('en-IN', {
        month: 'short',
      }),
    );
  }

  return result;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(value);
}

function getMemberName(loan: LoanWithDetails) {
  return (
    loan?.member?.profile?.full_name ||
    'Unknown member'
  );
}

function getBookTitle(loan: LoanWithDetails) {
  return (
    loan?.book_copy?.book?.title ||
    'Unknown book'
  );
}

function activityTone(
  type: string,
): Tone {
  if (type === 'Issue') {
    return 'accent';
  }

  if (type === 'Return') {
    return 'success';
  }

  if (type === 'Reservation') {
    return 'primary';
  }

  if (type === 'Fine') {
    return 'warning';
  }

  if (
    type === 'Report' ||
    type === 'Lab Manual'
  ) {
    return 'primary';
  }

  return 'primary';
}

async function loadDashboardData(): Promise<DashboardData> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  let memberId: string | null = null;
  let role: string | null = null;
  if (userId) {
    const { data: profileData } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle();
    role = profileData?.role ?? null;

    const { data: memberData } = await supabase
      .from('members')
      .select('id')
      .eq('profile_id', userId)
      .maybeSingle();
    memberId = memberData?.id ?? null;
  }

  const isStaff = role === 'staff';
  const isHod = role === 'hod';
  const isFaculty = role === 'faculty';

  const [
    books,
    labManuals,
    reports,
    members,
    activeLoans,
    loanHistory,
    myLoans,
    reservationsResult,
    finesResult,
    auditResult,
    settings,
  ] = await Promise.all([
    getBooks(),
    getLabManuals(),
    getReports(),
    isStaff ? Promise.resolve([]) : getMembers(),
    isStaff || isHod ? Promise.resolve([]) : getActiveLoans(),
    isStaff || isHod ? Promise.resolve([]) : getLoanHistory(),
    memberId ? getMyLoans().catch(() => []) : Promise.resolve([]),
    isHod
      ? (memberId
          ? getMyReservations().catch(() => [])
          : Promise.resolve([]))
      : isStaff
        ? (memberId
            ? supabase
                .from('reservations')
                .select('*')
                .eq('member_id', memberId)
                .order('created_at', { ascending: false })
            : Promise.resolve({ data: [], error: null }))
        : supabase
            .from('reservations')
            .select('*')
            .order('created_at', {
              ascending: false,
            }),

    isHod
      ? (memberId
          ? supabase
              .from('fines')
              .select('*')
              .eq('member_id', memberId)
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [], error: null }))
      : isStaff
        ? (memberId
            ? supabase
                .from('fines')
                .select('*')
                .eq('member_id', memberId)
                .order('created_at', { ascending: false })
            : Promise.resolve({ data: [], error: null }))
        : supabase
            .from('fines')
            .select('*')
            .order('created_at', {
              ascending: false,
            }),

    isHod
      ? Promise.resolve({ data: [], error: null })
      : isStaff
        ? Promise.resolve({ data: [], error: null })
        : supabase
            .from('audit_logs')
            .select('*')
            .order('created_at', {
              ascending: false,
            })
            .limit(15),

    getLibrarySettings().catch(() => ({ faculty_borrow_limit: 10 })),
  ]);

  const now = new Date();

  const today = utcCalendarDate();

  /*
   * ---------------------------------------------------------
   * Basic database results
   * ---------------------------------------------------------
   */

  const reservations: Reservation[] =
    isHod
      ? ((reservationsResult ?? []) as unknown as Reservation[])
      : ((reservationsResult as { error: unknown; data: unknown }).error
        ? []
        : ((reservationsResult as { data: unknown }).data ?? []) as unknown as Reservation[]);

  const fines: DashboardFine[] =
    ((finesResult as { error: unknown; data: unknown }).error
      ? []
      : ((finesResult as { data: unknown }).data ?? []) as unknown as DashboardFine[]);

  const audits: DashboardAudit[] =
    auditResult.error
      ? []
      : ((auditResult.data ?? []) as unknown as DashboardAudit[]);

  const myReservations = memberId
    ? reservations.filter((r) => r.member_id === memberId)
    : [];
  const myActiveReservations = myReservations.filter((r) => {
    const st = String(r.status ?? '').toLowerCase();
    return !['cancelled', 'completed', 'fulfilled'].includes(st);
  });
  const myPendingReservations = myActiveReservations.filter(
    (r) => String(r.status ?? '').toLowerCase() === 'pending'
  );

  const myFines = memberId ? fines.filter((f) => f.member_id === memberId) : [];
  const myActiveFines = myFines.filter((f) => {
    const st = String(f.status ?? '').toLowerCase();
    return !['paid', 'settled', 'waived', 'cancelled'].includes(st);
  });
  const myFineAmount = myActiveFines.reduce((sum, f) => {
    const raw =
      f.amount ??
      f.fine_amount ??
      f.balance ??
      f.outstanding_amount ??
      f.total_amount ??
      0;
    const amt = Number(raw);
    return Number.isFinite(amt) ? sum + amt : sum;
  }, 0);

  const staffOverdueLoans = myLoans.filter((loan) => {
    if (loan.status === 'overdue') return true;
    if (!loan.due_date) return false;
    return loan.due_date.slice(0, 10) < today;
  });

  const staffAttention: DashboardData['attention'] = [];
  if (staffOverdueLoans.length > 0) {
    staffAttention.push({
      type: 'Overdue',
      title: `${staffOverdueLoans.length} overdue loan${staffOverdueLoans.length === 1 ? '' : 's'}`,
      detail: 'Return overdue books to avoid accumulating further fines.',
      tone: 'error',
      target: 'my-loans',
    });
  }
  if (myPendingReservations.length > 0) {
    staffAttention.push({
      type: 'Reservation',
      title: `${myPendingReservations.length} pending reservation${myPendingReservations.length === 1 ? '' : 's'}`,
      detail: 'Your book reservations are awaiting processing.',
      tone: 'warning',
      target: 'reservations',
    });
  }
  if (myActiveFines.length > 0) {
    staffAttention.push({
      type: 'Fine',
      title: `${myActiveFines.length} outstanding fine${myActiveFines.length === 1 ? '' : 's'}`,
      detail: myFineAmount > 0 ? `${formatCurrency(myFineAmount)} outstanding.` : 'Review outstanding fines.',
      tone: 'warning',
      target: 'fines',
    });
  }
  if (staffAttention.length === 0) {
    staffAttention.push({
      type: 'Healthy',
      title: 'Nothing requires attention',
      detail: 'Your library account is currently up to date.',
      tone: 'success',
    });
  }

  const currentMonth = monthKey(now);

  /*
   * ---------------------------------------------------------
   * BOOKS / PHYSICAL COPIES
   * ---------------------------------------------------------
   */

  const copies = books.flatMap(
    (book: BookWithDetails) => book.copies ?? [],
  );

  const available = copies.filter(
    (copy) =>
      copy.status === 'available',
  ).length;

  /*
   * ---------------------------------------------------------
   * LOANS
   * ---------------------------------------------------------
   *
   * activeLoans should contain currently open loans.
   * We independently calculate overdue using both:
   *
   *   1. loan.status === 'overdue'
   *   2. due_date < today
   *
   * This prevents the dashboard from depending only
   * on a background overdue-status update.
   */

  const overdueLoans = activeLoans.filter(
    (loan: LoanWithDetails) => {
      if (loan.status === 'overdue') {
        return true;
      }

      if (!loan.due_date) {
        return false;
      }

      return loan.due_date.slice(0, 10) < today;
    },
  );

  /*
   * ---------------------------------------------------------
   * RESERVATIONS
   * ---------------------------------------------------------
   *
   * Cancelled reservations are not active.
   *
   * The main dashboard reservation metric represents
   * reservations that still require processing.
   */

  const activeReservations =
    reservations.filter(
      (reservation: Reservation) => {
        const status = String(
          reservation.status ?? '',
        ).toLowerCase();

        return ![
          'cancelled',
          'completed',
          'fulfilled',
        ].includes(status);
      },
    );

  const pendingReservations =
    activeReservations.filter(
      (reservation: Reservation) =>
        String(
          reservation.status ?? '',
        ).toLowerCase() === 'pending',
    );

  /*
   * ---------------------------------------------------------
   * FINES
   * ---------------------------------------------------------
   *
   * Only unpaid/outstanding fines count.
   *
   * Paid, settled, waived and cancelled
   * fines do not appear in the dashboard total.
   */

  const activeFines = fines.filter(
    (fine: DashboardFine) => {
      const status = String(
        fine.status ?? '',
      ).toLowerCase();

      return ![
        'paid',
        'settled',
        'waived',
        'cancelled',
      ].includes(status);
    },
  );

  const fineAmount =
    activeFines.reduce(
      (
        sum: number,
        fine: DashboardFine,
      ) => {
        const raw =
          fine.amount ??
          fine.fine_amount ??
          fine.balance ??
          fine.outstanding_amount ??
          fine.total_amount ??
          0;

        const amount = Number(raw);

        if (!Number.isFinite(amount)) {
          return sum;
        }

        return sum + amount;
      },
      0,
    );

  /*
   * ---------------------------------------------------------
   * LOAN HISTORY
   * ---------------------------------------------------------
   */

  const history = Array.isArray(
    loanHistory,
  )
    ? loanHistory
    : [];

  const monthKeys = Array.from(
    { length: 6 },
    (_, index) => {
      const date = new Date(
        now.getFullYear(),
        now.getMonth() -
          (5 - index),
        1,
      );

      return monthKey(date);
    },
  );

  const issuedLastSixMonths =
    monthKeys.map((key) =>
      history.filter(
        (loan: LoanWithDetails) => {
          const date = new Date(
            loan.issued_at ??
              loan.created_at,
          );

          return (
            monthKey(date) === key
          );
        },
      ).length,
    );

  const returnedLastSixMonths =
    monthKeys.map((key) =>
      history.filter(
        (loan: LoanWithDetails) => {
          if (!loan.returned_at) {
            return false;
          }

          return (
            monthKey(
              new Date(
                loan.returned_at,
              ),
            ) === key
          );
        },
      ).length,
    );

  const returned = history.filter(
    (loan: LoanWithDetails) =>
      Boolean(loan.returned_at),
  ).length;

  /*
   * ---------------------------------------------------------
   * MOST BORROWED BOOKS
   * ---------------------------------------------------------
   */

  const copyToBook =
    new Map<string, string>();

  books.forEach((book: BookWithDetails) => {
    (book.copies ?? []).forEach(
      (copy) => {
        copyToBook.set(
          copy.id,
          book.title,
        );
      },
    );
  });

  const borrowCounts =
    new Map<string, number>();

  history.forEach(
    (loan: LoanWithDetails) => {
      const title =
        getBookTitle(loan) ||
        copyToBook.get(
          loan.book_copy_id,
        ) ||
        'Unknown book';

      borrowCounts.set(
        title,
        (borrowCounts.get(title) ??
          0) + 1,
      );
    },
  );

  const mostBorrowed =
    [...borrowCounts.entries()]
      .map(
        ([title, count]) => ({
          title,
          count,
        }),
      )
      .sort(
        (a, b) =>
          b.count - a.count,
      )
      .slice(0, 5);

  /*
   * ---------------------------------------------------------
   * UPCOMING RETURNS
   * ---------------------------------------------------------
   */

  const upcomingReturns =
    activeLoans
      .map((loan: LoanWithDetails) => {
        return {
          title:
            getBookTitle(loan),
          member:
            getMemberName(loan),
          dueDate:
            loan.due_date,
          daysLeft: calendarDaysBetween(
            today,
            loan.due_date.slice(0, 10),
          ),
        };
      })
      .filter(
        (item) =>
          item.daysLeft >= 0 &&
          item.daysLeft <= 7,
      )
      .sort(
        (a, b) =>
          a.daysLeft -
          b.daysLeft,
      )
      ;

  /*
   * ---------------------------------------------------------
   * MEMBER STATISTICS
   * ---------------------------------------------------------
   */

  const memberRows: ProfileWithMember[] = members;

  const activeMemberCount =
    memberRows.filter(
      (row) =>
        row.member?.is_active !==
        false,
    ).length;

  const activeBorrowerIds =
    new Set(
      activeLoans
        .map(
          (loan: LoanWithDetails) =>
            loan.member_id,
        )
        .filter(Boolean),
    );

  const memberIdsWithHistory =
    new Set(
      history
        .map(
          (loan: LoanWithDetails) =>
            loan.member_id,
        )
        .filter(Boolean),
    );

  const newMembersThisMonth =
    memberRows.filter(
      (row) => {
        const date = new Date(
          row.member
            ?.membership_date ??
            row.created_at,
        );

        return (
          monthKey(date) ===
          currentMonth
        );
      },
    ).length;

  /*
   * ---------------------------------------------------------
   * ACADEMIC RESOURCES
   * ---------------------------------------------------------
   */

  const newReportsThisMonth =
    reports.filter(
      (report: Report) =>
        monthKey(
          new Date(
            report.created_at,
          ),
        ) === currentMonth,
    ).length;

  const newManualsThisMonth =
    labManuals.filter(
      (manual: LabManual) =>
        monthKey(
          new Date(
            manual.created_at,
          ),
        ) === currentMonth,
    ).length;

  /*
   * ---------------------------------------------------------
   * ATTENTION REQUIRED
   * ---------------------------------------------------------
   */

  const attention: DashboardData['attention'] =
    [];

  if (overdueLoans.length > 0 && !isHod && !isFaculty) {
    attention.push({
      type: 'Overdue',
      title: `${
        overdueLoans.length
      } book${
        overdueLoans.length === 1
          ? ''
          : 's'
      } overdue`,
      detail:
        'Return or follow up on overdue loans.',
      tone: 'error',
      target: 'overdue-books',
    });
  }

  if (
    pendingReservations.length >
    0 &&
    !isHod &&
    !isFaculty
  ) {
    attention.push({
      type: 'Reservation',
      title: `${
        pendingReservations.length
      } pending reservation${
        pendingReservations.length ===
        1
          ? ''
          : 's'
      }`,
      detail:
        'Reservations are waiting for processing.',
      tone: 'warning',
      target: 'reservations',
    });
  }

  if (!isHod && !isFaculty && activeFines.length > 0) {
    attention.push({
      type: 'Fine',
      title: `${
        activeFines.length
      } outstanding fine${
        activeFines.length === 1
          ? ''
          : 's'
      }`,
      detail:
        fineAmount > 0
          ? `${formatCurrency(
              fineAmount,
            )} outstanding.`
          : 'Review outstanding fines.',
      tone: 'warning',
      target: 'fines',
    });
  }

  if (
    !isHod &&
    !isFaculty &&
    available === 0 &&
    copies.length > 0
  ) {
    attention.push({
      type: 'Inventory',
      title:
        'No copies currently available',
      detail:
        'All physical copies are issued or unavailable.',
      tone: 'warning',
      target: 'books',
    });
  }

  if (attention.length === 0) {
    attention.push({
      type: 'Healthy',
      title:
        'Nothing requires attention',
      detail:
        'The library is currently up to date.',
      tone: 'success',
    });
  }

  /*
   * ---------------------------------------------------------
   * RECENT ACTIVITY
   * ---------------------------------------------------------
   */

  const recentActivity: DashboardData['recentActivity'] =
    [];

  history
    .slice(0, 8)
    .forEach((loan: LoanWithDetails) => {
      const returnedAt =
        loan.returned_at;

      recentActivity.push({
        id: `loan-${loan.id}`,
        type: returnedAt
          ? 'Return'
          : 'Issue',
        title: `${
          getBookTitle(loan)
        } ${
          returnedAt
            ? 'returned'
            : 'issued'
        }`,
        detail: `${
          returnedAt
            ? 'From'
            : 'To'
        } ${getMemberName(
          loan,
        )}`,
        timestamp:
          returnedAt ??
          loan.issued_at ??
          loan.created_at,
        tone: returnedAt
          ? 'success'
          : 'accent',
      });
    });

  pendingReservations
    .slice(0, 5)
    .forEach(
      (reservation: Reservation) => {
        recentActivity.push({
          id: `reservation-${reservation.id}`,
          type: 'Reservation',
          title:
            'Book reservation created',
          detail: `Reservation status: ${reservation.status}`,
          timestamp:
            reservation.created_at,
          tone: 'primary',
        });
      },
    );

  audits
    .slice(0, 8)
    .forEach((audit: DashboardAudit) => {
      recentActivity.push({
        id: `audit-${audit.id}`,
        type: 'Activity',
        title:
          audit.action ||
          'System activity',
        detail:
          audit.entity_type ||
          'Library system',
        timestamp:
          audit.created_at,
        tone:
          activityTone(
            'Activity',
          ),
      });
    });

  reports
    .slice(0, 3)
    .forEach((report: Report) => {
      recentActivity.push({
        id: `report-${report.id}`,
        type: 'Report',
        title: `Project report added: ${report.project_title}`,
        detail:
          report.student_name ||
          'Academic resource',
        timestamp:
          report.created_at,
        tone: 'primary',
      });
    });

  labManuals
    .slice(0, 3)
    .forEach((manual: LabManual) => {
      recentActivity.push({
        id: `manual-${manual.id}`,
        type: 'Lab Manual',
        title: `Lab manual added: ${manual.title}`,
        detail:
          manual.subject_code ||
          'Academic resource',
        timestamp:
          manual.created_at,
        tone: 'primary',
      });
    });

  recentActivity.sort(
    (a, b) =>
      new Date(
        b.timestamp,
      ).getTime() -
      new Date(
        a.timestamp,
      ).getTime(),
  );

  /*
   * ---------------------------------------------------------
   * FINAL DASHBOARD DATA
   * ---------------------------------------------------------
   */

  return {
    books: books.length,

    labManuals:
      labManuals.length,

    reports:
      reports.length,

    members:
      activeMemberCount,

    issued:
      activeLoans.length,

    overdue:
      overdueLoans.length,

    reservations:
      pendingReservations.length,

    pendingReservations:
      pendingReservations.length,

    fines:
      activeFines.length,

    fineAmount,

    available,

    totalCopies:
      copies.length,

    returned,

    issuedLastSixMonths,

    returnedLastSixMonths,

    mostBorrowed,

    upcomingReturns,

    attention:
      attention.slice(0, 5),

    recentActivity:
      recentActivity.slice(0, 8),

    newMembersThisMonth,

    activeBorrowers:
      activeBorrowerIds.size,

    neverBorrowed:
      Math.max(
        activeMemberCount -
          memberIdsWithHistory.size,
        0,
      ),

    newReportsThisMonth,

    newManualsThisMonth,

    myActiveLoansCount: myLoans.length,
    myReservationsCount: myActiveReservations.length,
    myPendingReservationsCount: myPendingReservations.length,
    myFinesCount: myActiveFines.length,
    myFineAmount,
    facultyBorrowLimit: (settings as { faculty_borrow_limit?: number }).faculty_borrow_limit ?? 10,
    staffAttention,
  };
}

export function DashboardPage({
  onNavigate,
}: DashboardPageProps) {
  const { profile } =
    useAuth();

  const [data, setData] =
    useState<DashboardData>(
      emptyData,
    );

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState('');

  const [lastUpdated, setLastUpdated] =
    useState<Date | null>(null);

  const load =
    useCallback(async () => {
      setLoading(true);
      setError('');

      try {
        const next =
          await loadDashboardData();

        setData(next);
        setLastUpdated(
          new Date(),
        );
      } catch (cause) {
        console.error(
          'Dashboard load failed:',
          cause,
        );

        setError(
          cause instanceof Error
            ? cause.message
            : 'Unable to load dashboard data.',
        );
      } finally {
        setLoading(false);
      }
    }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!profile) {
    return null;
  }

  const role =
    profile.role;

  const isFaculty = role === 'faculty';

  const roleLabel =
    getRoleLabel(role);

  const allowedViews = getAllowedViews(role);

  const greetingName =
  role === 'admin'
    ? 'System Administrator'
    : getFirstName(
        profile.full_name,
      );

  const canReports =
    canAccessView(
      role,
      'reports',
    );

  const canMembers =
    canAccessView(
      role,
      'members',
    );

  const canBooks =
    canAccessView(
      role,
      'books',
    );

  const canIssueReturn =
    canAccessView(
      role,
      'issue-return',
    );

  const canOverdueBooks =
  canAccessView(
    role,
    'overdue-books',
  );

  const canReservations =
    canAccessView(
      role,
      'reservations',
    );

  const canFines =
    canAccessView(
      role,
      'fines',
    );

  const labels =
    monthLabels();

  const chartMax =
    Math.max(
      ...data.issuedLastSixMonths,
      ...data.returnedLastSixMonths,
      1,
    );

  const totalResources =
    data.books +
    data.labManuals +
    data.reports;

  /*
   * ---------------------------------------------------------
   * DASHBOARD CARDS
   * ---------------------------------------------------------
   */

  const cards = [
    {
      label: 'Book Titles',
      value: data.books,
      hint: `${
        data.totalCopies
      } physical cop${
        data.totalCopies === 1
          ? 'y'
          : 'ies'
      }`,
      icon: BookOpen,
      tone: 'primary' as Tone,
      target:
        'books' as ViewId,
      enabled: canBooks,
    },

    {
      label: 'Lab Manuals',
      value: data.labManuals,
      hint: `${data.newManualsThisMonth} added this month`,
      icon: FlaskConical,
      tone: 'primary' as Tone,
      target:
        'lab-manual' as ViewId,
      enabled: true,
    },

    {
      label: 'Project Reports',
      value: data.reports,
      hint: `${data.newReportsThisMonth} added this month`,
      icon: FileText,
      tone: 'primary' as Tone,
      target:
        'reports' as ViewId,
      enabled: canReports,
    },

    {
      label: 'Members',
      value: data.members,
      hint: `${data.newMembersThisMonth} new this month`,
      icon: Users,
      tone: 'success' as Tone,
      target:
        'members' as ViewId,
      enabled: canMembers,
    },

   {
      label: 'Issued',
      value: data.issued,
      hint: 'Currently issued copies',
      icon: ArrowRightLeft,
     tone: 'accent' as Tone,
     target:
       'issue-return' as ViewId,
     enabled:
       canIssueReturn,
  },

    {
      label: 'Overdue',
      value: data.overdue,
      hint:
        data.overdue > 0
          ? 'Requires follow-up'
          : 'No overdue books',
      icon: AlertTriangle,
      tone: 'error' as Tone,
       target:
        'overdue-books' as ViewId,
       enabled:
         canOverdueBooks,
      },

    {
      label: 'Reservations',
      value: data.reservations,
      hint: `${data.pendingReservations} pending`,
      icon: CalendarDays,
      tone: 'primary' as Tone,
      target:
        'reservations' as ViewId,
      enabled:
        canReservations,
    },

    {
      label: 'Fines',
      value: data.fines,
      hint:
        data.fineAmount > 0
          ? `${formatCurrency(
              data.fineAmount,
            )} outstanding`
          : 'No outstanding amount',
      icon: IndianRupee,
      tone: 'warning' as Tone,
      target:
        'fines' as ViewId,
      enabled: canFines,
    },

    {
      label: 'Available',
      value: data.available,
      hint:
        'Copies available for issue',
      icon: CheckCircle2,
      tone: 'success' as Tone,
      target:
        'books' as ViewId,
      enabled: canBooks,
    },
  ];

  const viewCards: Array<{
    label: string;
    value: number;
    hint: string;
    icon: typeof BookOpen;
    tone: Tone;
    target: ViewId;
    enabled: boolean;
  }> =
    role === 'hod' || role === 'faculty'
      ? allowedViews
          .filter((view) => view !== 'dashboard')
          .map((view) => {
            switch (view) {
              case 'books':
                return {
                  label: 'Book Titles',
                  value: data.books,
                  hint: `${
                    data.totalCopies
                  } physical cop${
                    data.totalCopies === 1 ? 'y' : 'ies'
                  }`,
                  icon: BookOpen,
                  tone: 'primary' as Tone,
                  target: 'books' as ViewId,
                  enabled: true,
                };

              case 'reports':
                return {
                  label: 'Project Reports',
                  value: data.reports,
                  hint: `${data.newReportsThisMonth} added this month`,
                  icon: FileText,
                  tone: 'primary' as Tone,
                  target: 'reports' as ViewId,
                  enabled: true,
                };

              case 'lab-manual':
                return {
                  label: 'Lab Manuals',
                  value: data.labManuals,
                  hint: `${data.newManualsThisMonth} added this month`,
                  icon: FlaskConical,
                  tone: 'primary' as Tone,
                  target: 'lab-manual' as ViewId,
                  enabled: true,
                };

              case 'members':
                return {
                  label: 'Members',
                  value: data.members,
                  hint: `${data.newMembersThisMonth} new this month`,
                  icon: Users,
                  tone: 'success' as Tone,
                  target: 'members' as ViewId,
                  enabled: true,
                };

              case 'reservations':
                return {
                  label: 'Reservations',
                  value: data.myReservationsCount,
                  hint: `${data.myPendingReservationsCount} pending`,
                  icon: CalendarDays,
                  tone: 'primary' as Tone,
                  target: 'reservations' as ViewId,
                  enabled: true,
                };

              case 'my-loans':
                return {
                  label: 'My Loans',
                  value: data.myActiveLoansCount,
                  hint: 'Your active loans',
                  icon: ArrowRightLeft,
                  tone: 'accent' as Tone,
                  target: 'my-loans' as ViewId,
                  enabled: true,
                };

              case 'notifications':
                return {
                  label: 'Notifications',
                  value: 0,
                  hint: 'View system notifications',
                  icon: Bell,
                  tone: 'primary' as Tone,
                  target: 'notifications' as ViewId,
                  enabled: true,
                };

              case 'fines':
                return {
                  label: 'Fines',
                  value: data.myFinesCount,
                  hint: data.myFineAmount > 0 ? `${formatCurrency(data.myFineAmount)} outstanding` : 'No outstanding amount',
                  icon: IndianRupee,
                  tone: 'warning' as Tone,
                  target: 'fines' as ViewId,
                  enabled: true,
                };

              default:
                return null;
            }
          })
          .filter(Boolean) as unknown as Array<{
    label: string;
    value: number;
    hint: string;
    icon: typeof BookOpen;
    tone: Tone;
    target: ViewId;
    enabled: boolean;
  }>
      : cards;

  /*

   * ---------------------------------------------------------
   * QUICK ACTIONS
   * ---------------------------------------------------------
   */

  const quickActions = (() => {
    if (role === 'hod') {
      return [
        canReports && {
          label: 'Project Reports',
          icon: FileText,
          target: 'reports' as ViewId,
        },
        {
          label: 'Lab Manuals',
          icon: FlaskConical,
          target: 'lab-manual' as ViewId,
        },
      ].filter(Boolean);
    }

    return [
      canIssueReturn && {
        label: 'Issue / Return',
        icon: ArrowRightLeft,
        target:
          'issue-return' as ViewId,
      },

      canMembers && {
        label: 'Add Member',
        icon: Users,
        target:
          'members' as ViewId,
      },

      canBooks && {
        label: 'Add Book',
        icon: BookOpen,
        target:
          'books' as ViewId,
      },

    canReports && {
      label: 'Project Reports',
      icon: FileText,
      target:
        'reports' as ViewId,
    },
    ].filter(Boolean);
  })() as unknown as {
    label: string;
    icon: typeof Users;
    target: ViewId;
  }[];

  const attentionCount =
    data.overdue +
    data.pendingReservations +
    data.fines;

  const collectionRows = [
    ['Books', data.books],
    ['Lab Manuals', data.labManuals],
    [
      'Project Reports',
      data.reports,
    ],
  ];

  const isStaff = role === 'staff';

  if (isStaff) {
    const staffCards = [
      {
        label: 'Books',
        value: data.books,
        hint: `${data.totalCopies} physical copies`,
        icon: BookOpen,
        tone: 'primary' as Tone,
        target: 'books' as ViewId,
        enabled: canAccessView(role, 'books'),
      },
      {
        label: 'Lab Manuals',
        value: data.labManuals,
        hint: `${data.newManualsThisMonth} added this month`,
        icon: FlaskConical,
        tone: 'primary' as Tone,
        target: 'lab-manual' as ViewId,
        enabled: canAccessView(role, 'lab-manual'),
      },
      {
        label: 'Project Reports',
        value: data.reports,
        hint: `${data.newReportsThisMonth} added this month`,
        icon: FileText,
        tone: 'primary' as Tone,
        target: 'reports' as ViewId,
        enabled: canAccessView(role, 'reports'),
      },
      {
        label: 'My Loans',
        value: data.myActiveLoansCount,
        hint: `${data.myActiveLoansCount} of ${data.facultyBorrowLimit} active loans`,
        icon: ArrowRightLeft,
        tone: 'accent' as Tone,
        target: 'my-loans' as ViewId,
        enabled: canAccessView(role, 'my-loans'),
      },
      {
        label: 'Reservations',
        value: data.myReservationsCount,
        hint: `${data.myPendingReservationsCount} pending`,
        icon: CalendarDays,
        tone: 'primary' as Tone,
        target: 'reservations' as ViewId,
        enabled: canAccessView(role, 'reservations'),
      },
      {
        label: 'Fines',
        value: data.myFinesCount,
        hint: data.myFineAmount > 0 ? `${formatCurrency(data.myFineAmount)} outstanding` : 'No outstanding amount',
        icon: IndianRupee,
        tone: 'warning' as Tone,
        target: 'fines' as ViewId,
        enabled: canAccessView(role, 'fines'),
      },
      {
        label: 'Notifications',
        value: '—',
        hint: 'View system notifications',
        icon: Bell,
        tone: 'primary' as Tone,
        target: 'notifications' as ViewId,
        enabled: canAccessView(role, 'notifications'),
      },
    ];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-3xl font-semibold text-primary-900">
              {getGreeting()}, {greetingName}
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Department Library Management System · <span className="font-medium text-primary-700">{roleLabel}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {lastUpdated && (
              <span className="hidden text-xs text-gray-400 sm:inline">
                Updated {formatRelativeTime(lastUpdated.toISOString())}
              </span>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void load()}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            Dashboard data could not be loaded completely: {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {staffCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                disabled={!card.enabled}
                onClick={() => card.enabled && onNavigate(card.target)}
                className={`rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm transition ${
                  card.enabled
                    ? 'hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md'
                    : 'cursor-default'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-gray-500">{card.label}</p>
                    <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                      {loading ? '—' : card.value}
                    </p>
                  </div>
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                    <Icon className="h-5 w-5" />
                  </span>
                </div>
                <p className="mt-3 text-xs text-gray-400">{card.hint}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Attention Required"
              subtitle="Your personal library items needing action"
              action={<AlertTriangle className="h-5 w-5 text-amber-500" />}
            />
            <CardBody>
              <div className="space-y-3">
                {data.staffAttention.map((item, index) => (
                  <button
                    key={`${item.type}-${index}`}
                    type="button"
                    onClick={() => item.target && onNavigate(item.target)}
                    disabled={!item.target}
                    className={`w-full rounded-xl border p-4 text-left transition ${
                      item.tone === 'success'
                        ? 'border-emerald-100 bg-emerald-50'
                        : item.tone === 'error'
                          ? 'border-red-100 bg-red-50 hover:border-red-200'
                          : 'border-amber-100 bg-amber-50 hover:border-amber-200'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {item.tone === 'success' ? (
                        <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-primary-900">{item.title}</p>
                        <p className="mt-1 text-xs text-gray-500">{item.detail}</p>
                      </div>
                      {item.target && <ChevronRight className="h-4 w-4 text-gray-400" />}
                    </div>
                  </button>
                ))}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Quick Navigation"
              subtitle="Jump to your modules"
            />
            <CardBody>
              <div className="space-y-2">
                {[
                  { label: 'Books', count: data.books, target: 'books' as ViewId },
                  { label: 'Project Reports', count: data.reports, target: 'reports' as ViewId },
                  { label: 'Lab Manuals', count: data.labManuals, target: 'lab-manual' as ViewId },
                  { label: 'My Loans', count: data.myActiveLoansCount, target: 'my-loans' as ViewId },
                  { label: 'Reservations', count: data.myReservationsCount, target: 'reservations' as ViewId },
                  { label: 'Fines', count: data.myFinesCount, target: 'fines' as ViewId },
                  { label: 'Notifications', count: 0, target: 'notifications' as ViewId },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => onNavigate(item.target)}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-gray-50"
                  >
                    <span className="font-medium text-primary-800">{item.label}</span>
                    <span className="flex items-center gap-2 text-xs text-gray-400">
                      {typeof item.count === 'number' && item.count > 0 ? item.count : ''}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                ))}
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* -------------------------------------------------- */}
      {/* HEADER                                             */}
      {/* -------------------------------------------------- */}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-primary-900">
            {getGreeting()},{' '}
            {greetingName}
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            Department Library
            Management System ·{' '}
            <span className="font-medium text-primary-700">
              {roleLabel}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          {lastUpdated && (
            <span className="hidden text-xs text-gray-400 sm:inline">
              Updated{' '}
              {formatRelativeTime(
                lastUpdated.toISOString(),
              )}
            </span>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void load()
            }
            disabled={loading}
          >
            <RefreshCw
              className={`h-4 w-4 ${
                loading
                  ? 'animate-spin'
                  : ''
              }`}
            />

            Refresh
          </Button>
        </div>
      </div>

      {/* -------------------------------------------------- */}
      {/* ERROR                                              */}
      {/* -------------------------------------------------- */}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Dashboard data could not
          be loaded completely:{' '}
          {error}
        </div>
      )}

      {/* -------------------------------------------------- */}
      {/* STATISTICS                                         */}
      {/* -------------------------------------------------- */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {viewCards.map((card) => {
          const Icon =
            card.icon;

          return (
            <button
              key={card.label}
              type="button"
              disabled={
                !card.enabled
              }
              onClick={() =>
                card.enabled &&
                onNavigate(
                  card.target,
                )
              }
              className={`rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm transition ${
                card.enabled
                  ? 'hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md'
                  : 'cursor-default'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    {card.label}
                  </p>

                  <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                    {loading
                      ? '—'
                      : card.value}
                  </p>
                </div>

                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                  <Icon className="h-5 w-5" />
                </span>
              </div>

              <p className="mt-3 text-xs text-gray-400">
                {card.hint}
              </p>
            </button>
          );
        })}
      </div>

      {/* -------------------------------------------------- */}
      {/* ROLE OVERVIEW                                      */}
      {/* -------------------------------------------------- */}

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {role === 'librarian' && (
          <>
            <button
              type="button"
              onClick={() => onNavigate('books')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    Book Titles
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                    {loading ? '—' : data.books}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                  <BookOpen className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                Total titles in catalog
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-success-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    Members
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-success-700">
                    {loading ? '—' : data.members}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-success-50 text-success-700">
                  <Users className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                {data.newMembersThisMonth} new this month
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('overdue-books')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-error-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    Overdue Books
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-error-700">
                    {loading ? '—' : data.overdue}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-error-50 text-error-700">
                  <AlertTriangle className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                Requires follow-up
              </p>
            </button>
          </>
        )}

        {(role as string) === 'staff' && (
          <>
            <button
              type="button"
              onClick={() => onNavigate('books')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    Book Titles
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                    {loading ? '—' : data.books}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                  <BookOpen className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                Total titles in catalog
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('reservations')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    Reservations
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                    {loading ? '—' : data.reservations}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                  <CalendarDays className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                {data.pendingReservations} pending
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('my-loans')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-accent-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    My Loans
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-accent-700">
                    {loading ? '—' : data.issued}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-50 text-accent-700">
                  <ArrowRightLeft className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                Currently issued copies
              </p>
            </button>
          </>
        )}

        {role === 'faculty' && (
          <>
            <button
              type="button"
              onClick={() => onNavigate('books')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    Book Titles
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                    {loading ? '—' : data.books}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                  <BookOpen className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                Total titles in catalog
              </p>
            </button>

            {canReports && (
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md transition"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-gray-500">
                      Project Reports
                    </p>
                    <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                      {loading ? '—' : data.reports}
                    </p>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                    <FileText className="h-5 w-5" />
                  </div>
                </div>
                <p className="mt-3 text-xs text-gray-500">
                  {data.newReportsThisMonth} added this month
                </p>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('lab-manual')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    Lab Manuals
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                    {loading ? '—' : data.labManuals}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                  <FlaskConical className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                {data.newManualsThisMonth} added this month
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('reservations')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    My Reservations
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                    {loading ? '—' : data.myReservationsCount}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                  <CalendarDays className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                {data.myPendingReservationsCount} pending
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('fines')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-warning-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    My Fines
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-warning-700">
                    {loading ? '—' : data.myFinesCount}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-warning-50 text-warning-700">
                  <IndianRupee className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                {data.myFineAmount > 0 ? `${formatCurrency(data.myFineAmount)} outstanding` : 'No outstanding amount'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('my-loans')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-accent-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    My Loans
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-accent-700">
                    {loading ? '—' : data.myActiveLoansCount}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-50 text-accent-700">
                  <ArrowRightLeft className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                Your active loans
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-500">
                    Notifications
                  </p>
                  <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                    {loading ? '—' : 0}
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                  <Bell className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                Your unread notifications
              </p>
            </button>
          </>
        )}
      </div>

      {/* -------------------------------------------------- */}
      {/* ACTIVITY + ATTENTION                               */}
      {/* -------------------------------------------------- */}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {!isFaculty && (
          <Card className="xl:col-span-2">
            <CardHeader
              title="Issue / Return Activity"
              subtitle="Real circulation activity over the last 6 months"
              action={
                <div className="flex items-center gap-4 text-xs text-gray-500">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-primary-600" />
                    Issued
                  </span>

                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-accent-300" />
                    Returned
                  </span>
                </div>
              }
            />

            <CardBody>
              <div className="flex h-64 items-end gap-3 sm:gap-5">
                {labels.map(
                  (
                    label,
                    index,
                  ) => {
                    const issued =
                      data
                        .issuedLastSixMonths[
                        index
                        ] ?? 0;

                    const returned =
                      data
                        .returnedLastSixMonths[
                        index
                        ] ?? 0;

                    return (
                      <div
                        key={label}
                        className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                      >
                        <div className="flex w-full flex-1 items-end justify-center gap-1">
                          <div className="relative flex h-full w-1/2 max-w-8 items-end">
                            <div
                              className="w-full rounded-t bg-primary-600 transition-all"
                              style={{
                                height: `${
                                  (issued /
                                    chartMax) *
                                  100
                                }%`,
                                minHeight:
                                  issued
                                    ? 4
                                    : 0,
                              }}
                              title={`Issued: ${issued}`}
                            />

                            {issued >
                              0 && (
                              <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] text-gray-500">
                                {issued}
                              </span>
                            )}
                          </div>

                          <div className="relative flex h-full w-1/2 max-w-8 items-end">
                            <div
                              className="w-full rounded-t bg-accent-300 transition-all"
                              style={{
                                height: `${
                                  (returned /
                                    chartMax) *
                                  100
                                }%`,
                                minHeight:
                                  returned
                                    ? 4
                                    : 0,
                              }}
                              title={`Returned: ${returned}`}
                            />

                            {returned >
                              0 && (
                              <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] text-gray-500">
                                {returned}
                              </span>
                            )}
                          </div>
                        </div>

                        <span className="text-xs text-gray-400">
                          {label}
                        </span>
                      </div>
                    );
                  },
                )}
              </div>
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader
            title="Attention Required"
            subtitle="Items that may need action"
            action={
              <AlertTriangle className="h-5 w-5 text-amber-500" />
            }
          />

          <CardBody>
            <div className="space-y-3">
              {data.attention.map(
                (
                  item,
                  index,
                ) => (
                  <button
                    key={`${item.type}-${index}`}
                    type="button"
                    onClick={() =>
                      item.target &&
                      onNavigate(
                        item.target,
                      )
                    }
                    disabled={
                      !item.target
                    }
                    className={`w-full rounded-xl border p-4 text-left transition ${
                      item.tone ===
                      'success'
                        ? 'border-emerald-100 bg-emerald-50'
                        : item.tone ===
                            'error'
                          ? 'border-red-100 bg-red-50 hover:border-red-200'
                          : 'border-amber-100 bg-amber-50 hover:border-amber-200'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {item.tone ===
                      'success' ? (
                        <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" />
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-primary-900">
                          {item.title}
                        </p>

                        <p className="mt-1 text-xs text-gray-500">
                          {item.detail}
                        </p>
                      </div>

                      {item.target && (
                        <ChevronRight className="h-4 w-4 text-gray-400" />
                      )}
                    </div>
                  </button>
                ),
              )}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* -------------------------------------------------- */}
      {/* BORROWING / RETURNS / QUICK ACTIONS               */}
      {/* -------------------------------------------------- */}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Most Borrowed Books"
            subtitle="Based on circulation history"
          />

          <CardBody>
            {data.mostBorrowed
              .length === 0 ? (
              <EmptyState text="No borrowing history yet." />
            ) : (
              <div className="space-y-4">
                {data.mostBorrowed.map(
                  (
                    book,
                    index,
                  ) => (
                    <div
                      key={
                        book.title
                      }
                      className="flex items-center gap-3"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 text-sm font-semibold text-primary-700">
                        {index + 1}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-primary-900">
                          {book.title}
                        </p>

                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                          <div
                            className="h-full rounded-full bg-primary-600"
                            style={{
                              width: `${Math.max(
                                8,
                                (book.count /
                                  Math.max(
                                    data
                                      .mostBorrowed[0]
                                      ?.count ??
                                      1,
                                    1,
                                  )) *
                                  100,
                              )}%`,
                            }}
                          />
                        </div>
                      </div>

                      <span className="text-xs font-medium text-gray-500">
                        {book.count}
                      </span>
                    </div>
                  ),
                )}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Upcoming Returns"
            subtitle="Due within the next 7 days"
            action={
              <Clock3 className="h-5 w-5 text-gray-400" />
            }
          />

          <CardBody>
            {data
              .upcomingReturns
              .length === 0 ? (
              <EmptyState text="No upcoming returns in the next 7 days." />
            ) : (
              <div className="max-h-72 space-y-3 overflow-y-auto pr-2">
                {data.upcomingReturns.map(
                  (item) => (
                    <div
                      key={`${item.title}-${item.member}-${item.dueDate}`}
                      className="rounded-lg border border-gray-100 p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-primary-900">
                            {item.title}
                          </p>

                          <p className="mt-1 truncate text-xs text-gray-500">
                            {item.member}
                          </p>
                        </div>

                        <Badge
                          tone={
                            item.daysLeft ===
                            0
                              ? 'warning'
                              : 'primary'
                          }
                        >
                          {item.daysLeft ===
                          0
                            ? 'Today'
                            : `${item.daysLeft}d`}
                        </Badge>
                      </div>
                    </div>
                  ),
                )}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Quick Actions"
            subtitle="Common tasks"
          />

          <CardBody>
            <div className="grid grid-cols-2 gap-3">
              {quickActions.map(
                (action) => {
                  const Icon =
                    action.icon;

                  return (
                    <button
                      key={
                        action.label
                      }
                      type="button"
                      onClick={() =>
                        onNavigate(
                          action.target,
                        )
                      }
                      className="group rounded-xl border border-gray-200 p-4 text-left transition hover:border-primary-300 hover:bg-primary-50"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-100 text-primary-700 group-hover:bg-primary-700 group-hover:text-white">
                        <Icon className="h-4 w-4" />
                      </span>

                      <span className="mt-3 block text-sm font-medium text-primary-800">
                        {action.label}
                      </span>
                    </button>
                  );
                },
              )}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* -------------------------------------------------- */}
      {/* LIBRARY SUMMARY                                    */}
      {/* -------------------------------------------------- */}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Library Summary"
            subtitle={`Current database totals · ${totalResources} academic resources`}
          />

          <CardBody>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {collectionRows.map(
                ([label, value]) => (
                  <div
                    key={label}
                    className="rounded-xl bg-gray-50 p-5"
                  >
                    <p className="text-sm text-gray-500">
                      {label}
                    </p>

                    <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">
                      {value}
                    </p>

                    <p className="mt-1 text-xs text-gray-400">
                      {label ===
                      'Books'
                        ? `${data.available} copies currently available`
                        : label ===
                            'Lab Manuals'
                          ? `${data.newManualsThisMonth} added this month`
                          : `${data.newReportsThisMonth} added this month`}
                    </p>
                  </div>
                ),
              )}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <MiniMetric
                label="Active Borrowers"
                value={
                  data.activeBorrowers
                }
              />

              <MiniMetric
                label="Never Borrowed"
                value={
                  data.neverBorrowed
                }
              />

              <MiniMetric
                label="Returned"
                value={
                  data.returned
                }
              />

              <MiniMetric
                label="Attention Items"
                value={
                  attentionCount
                }
              />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Quick Navigation"
            subtitle="Jump to a module"
          />

          <CardBody>
            <div className="space-y-2">
              {[
                canBooks && {
                  label: 'Books',
                  count:
                    data.books,
                  target:
                    'books' as ViewId,
                },

                canMembers && {
                  label: 'Members',
                  count:
                    data.members,
                  target:
                    'members' as ViewId,
                },

                canReports && {
                  label:
                    'Project Reports',
                  count:
                    data.reports,
                  target:
                    'reports' as ViewId,
                },

                {
                  label:
                    'Lab Manuals',
                  count:
                    data.labManuals,
                  target:
                    'lab-manual' as ViewId,
                },
              ]
                .filter(
                  Boolean,
                )
                .map(
                  (item) => {
                    const navigationItem =
                      item as {
                        label: string;
                        count: number;
                        target: ViewId;
                      };

                    return (
                      <button
                        key={
                          navigationItem.label
                        }
                        type="button"
                        onClick={() =>
                          onNavigate(
                            navigationItem.target,
                          )
                        }
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-gray-50"
                      >
                        <span className="font-medium text-primary-800">
                          {
                            navigationItem.label
                          }
                        </span>

                        <span className="flex items-center gap-2 text-xs text-gray-400">
                          {
                            navigationItem.count
                          }

                          <ChevronRight className="h-3.5 w-3.5" />
                        </span>
                      </button>
                    );
                  },
                )}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* -------------------------------------------------- */}
      {/* RECENT ACTIVITY                                    */}
      {/* -------------------------------------------------- */}

      <Card>
        <CardHeader
          title="Recent Activity"
          subtitle="Latest circulation, reservations and academic-resource events"
        />

        <CardBody className="px-0 pb-0">
          {data
            .recentActivity
            .length === 0 ? (
            <div className="px-5 py-10">
              <EmptyState text="No recent activity found." />
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {data.recentActivity.map(
                (entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center gap-4 px-5 py-4"
                  >
                    <Badge
                      tone={
                        entry.tone
                      }
                    >
                      {entry.type}
                    </Badge>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-primary-900">
                        {entry.title}
                      </p>

                      <p className="truncate text-xs text-gray-500">
                        {entry.detail}
                      </p>
                    </div>

                    <span className="shrink-0 text-xs text-gray-400">
                      {formatRelativeTime(
                        entry.timestamp,
                      )}
                    </span>
                  </li>
                ),
              )}
            </ul>
          )}
        </CardBody>
      </Card>

      {/* -------------------------------------------------- */}
      {/* INSIGHTS                                           */}
      {/* -------------------------------------------------- */}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <InsightCard
          icon={TrendingUp}
          title="Collection Utilization"
          value={`${
            data.totalCopies
              ? Math.round(
                  (data.issued /
                    data.totalCopies) *
                    100,
                )
              : 0
          }%`}
          detail={`${data.issued} of ${data.totalCopies} physical copies currently issued`}
        />

        <InsightCard
          icon={Bell}
          title="Pending Attention"
          value={String(
            attentionCount,
          )}
          detail={
            attentionCount ===
            0
              ? 'No overdue, reservation or fine issue needs action.'
              : 'Review the Attention Required panel above.'
          }
        />

        <InsightCard
          icon={BarChart3}
          title="Academic Resources"
          value={String(
            totalResources,
          )}
          detail="Books, lab manuals and project reports in the system"
        />
      </div>
    </div>
  );
}

function MiniMetric({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-lg border border-gray-100 p-3">
      <p className="text-xs text-gray-400">
        {label}
      </p>

      <p className="mt-1 text-lg font-semibold text-primary-900">
        {value}
      </p>
    </div>
  );
}

function InsightCard({
  icon: Icon,
  title,
  value,
  detail,
}: {
  icon: typeof TrendingUp;
  title: string;
  value: string;
  detail: string;
}) {
  return (
    <Card>
      <CardBody>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
            <Icon className="h-5 w-5" />
          </span>

          <div>
            <p className="text-sm text-gray-500">
              {title}
            </p>

            <p className="mt-1 font-serif text-2xl font-semibold text-primary-900">
              {value}
            </p>

            <p className="mt-1 text-xs text-gray-400">
              {detail}
            </p>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

function EmptyState({
  text,
}: {
  text: string;
}) {
  return (
    <div className="flex min-h-24 items-center justify-center text-center text-sm text-gray-400">
      {text}
    </div>
  );
}
