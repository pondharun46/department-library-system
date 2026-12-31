import { useState, useEffect, useMemo, useRef, type FormEvent } from 'react';
import {
  BookOpen,
  Camera,
  User as UserIcon,
  X,
  Search,
  CheckCircle,
  AlertTriangle,
  Download,
  History,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { TableSkeleton } from '@/components/ui/TableSkeleton';
import { useAuth } from '@/hooks/useAuth';
import { useAccessibleModal } from '@/hooks/useAccessibleModal';
import { useToast } from '@/components/ui/Toast';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { downloadCsv } from '@/lib/csv';
import { createAuditLog } from '@/services/auditLogs';
import { getMembers } from '@/services/members';
import { createBookCopy, getBooks } from '@/services/books';
import {
  getActiveLoans,
  getLoanHistory,
  issueBook,
  renewBook,
  returnBookWithCondition,
  utcCalendarDate,
  calendarDaysBetween,
  syncOverdueFines,
} from '@/services/loans';
import { getLibrarySettings } from '@/services/settings';
import type { LibrarySettings } from '@/services/settings';
import { getAllReservations } from '@/services/reservations';
import { canManageCirculation } from '@/lib/permissions';
import type {
  ProfileWithMember,
  BookWithDetails,
  LoanWithDetails,
  BookCopy,
  ReservationWithDetails,
} from '@/types';
type ReturnCondition =
  | 'good'
  | 'minor_damage'
  | 'major_damage'
  | 'lost';
type ReturnResolution = 'replace' | 'charge';

const ACTIVE_LOANS_PAGE_SIZE_OPTIONS = [10, 25, 50] as const;
type ActiveLoansPageSize =
  (typeof ACTIVE_LOANS_PAGE_SIZE_OPTIONS)[number];

export function IssueReturnPage() {
  const { profile: currentUser } = useAuth();
  const toast = useToast();
  const isStaff = currentUser?.role === 'staff';
  const canRenew =
    currentUser?.role === 'admin' ||
    currentUser?.role === 'librarian' ||
    currentUser?.role === 'staff';
  const [activeTabState, setActiveTabState] = useState<
    'issue' | 'return' | 'history'
  >('issue');
  const activeTab = isStaff ? 'return' : activeTabState;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [members, setMembers] = useState<ProfileWithMember[]>([]);
  const [books, setBooks] = useState<BookWithDetails[]>([]);
  const [activeLoans, setActiveLoans] = useState<LoanWithDetails[]>([]);
  const [loanHistory, setLoanHistory] = useState<LoanWithDetails[]>([]);
  const [reservations, setReservations] =
    useState<ReservationWithDetails[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<
    'all' | 'returned' | 'lost'
  >('all');
  const [activeLoanSearch, setActiveLoanSearch] = useState('');
  const [activeLoanStatusFilter, setActiveLoanStatusFilter] = useState<
    'all' | 'active' | 'overdue'
  >('all');
  const [activeLoansPage, setActiveLoansPage] = useState(1);
  const [activeLoansPageSize, setActiveLoansPageSize] =
    useState<ActiveLoansPageSize>(25);
  const [librarySettings, setLibrarySettings] =
    useState<LibrarySettings | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMember, setSelectedMember] =
    useState<ProfileWithMember | null>(null);
  const [showMemberScanner, setShowMemberScanner] = useState(false);
  const [showCopyScanner, setShowCopyScanner] = useState(false);
  const [showReturnScanner, setShowReturnScanner] = useState(false);
  const [copySearch, setCopySearch] = useState('');
  const [selectedCopy, setSelectedCopy] = useState<{
    book: BookWithDetails;
    copy: BookCopy;
  } | null>(null);
  const memberSearchInputRef = useRef<HTMLInputElement>(null);
  const copySearchInputRef = useRef<HTMLInputElement>(null);
  const shouldFocusMemberSearchRef = useRef(false);
  const [dueDate, setDueDate] = useState<string>('');
  const [processing, setProcessing] = useState(false);
  // Return dialog state
  const [returnLoan, setReturnLoan] =
    useState<LoanWithDetails | null>(null);
  const [returnCondition, setReturnCondition] =
    useState<ReturnCondition>('good');
  const [renewLoan, setRenewLoan] =
  useState<LoanWithDetails | null>(null);

const [renewDueDate, setRenewDueDate] =
  useState('');
  const [returnResolution, setReturnResolution] =
    useState<ReturnResolution | null>(null);
  // Amount decided manually by the librarian.
  // This is intentionally NOT calculated automatically.
  const [librarianCharge, setLibrarianCharge] = useState('');
  // Replacement verification state (only used when resolution === 'replace').
  const [replacementVerified, setReplacementVerified] = useState(false);
  const [replacementAccession, setReplacementAccession] = useState('');
  const [replacementBarcode, setReplacementBarcode] = useState('');
  const [replacementLocation, setReplacementLocation] = useState('');
  const [replacementPriceInput, setReplacementPriceInput] = useState('');
  const renewDialogRef = useAccessibleModal(
    renewLoan !== null,
    () => {
      if (!processing) setRenewLoan(null);
    },
  );
  const returnDialogRef = useAccessibleModal(
    returnLoan !== null,
    () => {
      if (!processing) setReturnLoan(null);
    },
  );
  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      if (currentUser && (currentUser.role === 'admin' || currentUser.role === 'librarian')) {
        await syncOverdueFines();
      }

      const [
        membersData,
        booksData,
        loansData,
        historyData,
        reservationsData,
        settingsData,
      ] = await Promise.all([
        getMembers(),
        getBooks(),
        getActiveLoans(),
        getLoanHistory(),
        getAllReservations(['pending']),
        getLibrarySettings(),
      ]);
      setMembers(membersData.filter((m) => m.member !== null));
      setBooks(booksData);
      setActiveLoans(loansData);
      setLoanHistory(historyData);
      setReservations(reservationsData);
      setLibrarySettings(settingsData);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Failed to load data'
      );
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void loadData();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredMembers = useMemo(() => {
    if (!memberSearch) return [];
    const q = memberSearch.toLowerCase();
    return members
      .filter(
        (m) =>
          m.full_name.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q) ||
          m.member?.member_code.toLowerCase().includes(q) ||
          m.register_number?.toLowerCase().includes(q) ||
          m.roll_no?.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [members, memberSearch]);
  const heldReservationByCopyId = useMemo(() => {
    const holds = new Map<string, ReservationWithDetails>();

    for (const reservation of reservations) {
      if (
        reservation.status === 'pending' &&
        reservation.notified_at &&
        reservation.held_copy_id
      ) {
        holds.set(reservation.held_copy_id, reservation);
      }
    }

    return holds;
  }, [reservations]);

  const availableCopies = useMemo(() => {
    if (!copySearch) return [];
    const q = copySearch.toLowerCase();
    const results: {
      book: BookWithDetails;
      copy: BookCopy;
    }[] = [];
    const isIssuableCopy = (copy: BookCopy) =>
      copy.status === 'available' || copy.status === 'reserved';

    for (const book of books) {
      if (
        book.title.toLowerCase().includes(q) ||
        book.isbn?.toLowerCase().includes(q)
      ) {
        for (const copy of book.copies) {
          if (isIssuableCopy(copy)) {
            results.push({ book, copy });
          }
        }
      } else {
        for (const copy of book.copies) {
          if (
            isIssuableCopy(copy) &&
            (
              copy.accession_number
                ?.toLowerCase()
                .includes(q) ||
              copy.barcode?.toLowerCase().includes(q)
            )
          ) {
            results.push({ book, copy });
          }
        }
      }
    }
    return results.slice(0, 5);
  }, [books, copySearch]);

  const handleCopyScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    void handleCopyScanValue(normalizeScanValue(e.currentTarget.value));
  };

  const handleCopyScanValue = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const q = trimmed.toLowerCase();
    let found: {
      book: BookWithDetails;
      copy: BookCopy;
    } | null = null;
    for (const book of books) {
      if (
        book.isbn?.toLowerCase() === q ||
        book.book_code.toLowerCase() === q
      ) {
        const copy = book.copies.find(
          (c) => c.status === 'available' || c.status === 'reserved'
        );
        if (copy) {
          found = { book, copy };
          break;
        }
      }
      for (const copy of book.copies) {
        if (
          (copy.accession_number?.toLowerCase() === q ||
            copy.barcode?.toLowerCase() === q) &&
          (copy.status === 'available' || copy.status === 'reserved')
        ) {
          found = { book, copy };
          break;
        }
      }
      if (found) break;
    }
    setShowCopyScanner(false);
    if (found) {
      setSelectedCopy(found);
      setCopySearch('');
      toast.success(`Scanned "${found.book.title}" — copy ready to issue.`);
    } else {
      setCopySearch('');
      toast.error(`No matching book found for scan: ${value}`);
    }
  };

  const handleCopyScanResult = (value: string) => {
    const normalized = normalizeScanValue(value);
    setCopySearch(normalized);
    void handleCopyScanValue(normalized);
  };

  const handleMemberScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    void handleMemberScanValue(normalizeScanValue(e.currentTarget.value));
  };

  const handleMemberScanValue = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const q = trimmed.toLowerCase();
    const exact = members.find(
      (m) =>
        (m.roll_no ?? '').trim().toLowerCase() === q ||
        (m.register_number ?? '').trim().toLowerCase() === q ||
        m.email.toLowerCase() === q,
    );
    setShowMemberScanner(false);
    if (exact) {
      setSelectedMember(exact);
      setMemberSearch('');
      toast.success(`Selected ${exact.full_name}.`);
    } else {
      setMemberSearch('');
      toast.error(`No matching student found for scan: ${value}`);
    }
  };

  const normalizeScanValue = (value: string) =>
    value.replace(/[\r\n]/g, '').trim();

  const handleMemberScanResult = (value: string) => {
    const normalized = normalizeScanValue(value);
    setMemberSearch(normalized);
    void handleMemberScanValue(normalized);
  };

  const handleReturnScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    void handleReturnScanValue(e.currentTarget.value);
  };

  const handleReturnScanValue = (value: string) => {
    const normalized = normalizeScanValue(value);
    if (!normalized) return;
    const q = normalized.toLowerCase();
    const matches = activeLoans.filter((loan) => {
      const profile = loan.member?.profile;
      return (
        (profile?.roll_no ?? '').trim().toLowerCase() === q ||
        loan.member.member_code.toLowerCase() === q ||
        loan.book_copy.book.isbn?.toLowerCase() === q ||
        loan.book_copy.book.book_code.toLowerCase() === q ||
        loan.book_copy.accession_number.toLowerCase() === q ||
        loan.book_copy.barcode?.toLowerCase() === q ||
        loan.book_copy.book.title.toLowerCase() === q
      );
    });
    setShowReturnScanner(false);
    if (matches.length === 1) {
      setActiveLoanSearch('');
      handleReturn(matches[0]);
      toast.success(
        `Return ready for "${matches[0].book_copy.book.title}".`,
      );
    } else if (matches.length > 1) {
      setActiveLoanSearch(normalized);
      toast.info(
        `${matches.length} loans match scan "${value}". Filtering list.`,
      );
    } else {
      setActiveLoanSearch('');
      toast.error(`No active loan found for scan: ${value}`);
    }
  };

  const handleReturnScanResult = (value: string) => {
    const normalized = normalizeScanValue(value);
    setActiveLoanSearch(normalized);
    void handleReturnScanValue(normalized);
  };

  const selectedCopyHold = selectedCopy
    ? heldReservationByCopyId.get(selectedCopy.copy.id) ?? null
    : null;
  const selectedCopyHeldForAnotherMember = Boolean(
    selectedCopyHold &&
      selectedMember?.member &&
      selectedCopyHold.member_id !== selectedMember.member.id,
  );
  const filteredLoanHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return loanHistory.filter((loan) => {
      if (
        historyStatusFilter !== 'all' &&
        loan.status !== historyStatusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        loan.book_copy.book.title.toLowerCase().includes(q) ||
        loan.book_copy.book.book_code.toLowerCase().includes(q) ||
        loan.book_copy.accession_number.toLowerCase().includes(q) ||
        loan.book_copy.barcode?.toLowerCase().includes(q) ||
        loan.member.profile.full_name.toLowerCase().includes(q) ||
        loan.member.profile.email.toLowerCase().includes(q) ||
        loan.member.member_code.toLowerCase().includes(q)
      );
    });
  }, [loanHistory, historySearch, historyStatusFilter]);

  const filteredActiveLoans = useMemo(() => {
    const q = activeLoanSearch.trim().toLowerCase();
    const todayDate = utcCalendarDate();
    return activeLoans.filter((loan) => {
      const isOverdue = loan.due_date.slice(0, 10) < todayDate;
      if (activeLoanStatusFilter === 'overdue' && !isOverdue) {
        return false;
      }
      if (activeLoanStatusFilter === 'active' && isOverdue) {
        return false;
      }
      if (!q) return true;
      return (
        loan.book_copy.book.title.toLowerCase().includes(q) ||
        loan.book_copy.book.book_code.toLowerCase().includes(q) ||
        loan.book_copy.accession_number.toLowerCase().includes(q) ||
        loan.book_copy.barcode?.toLowerCase().includes(q) ||
        loan.member.profile.full_name.toLowerCase().includes(q) ||
        loan.member.profile.email.toLowerCase().includes(q) ||
        loan.member.member_code.toLowerCase().includes(q)
      );
    });
  }, [activeLoans, activeLoanSearch, activeLoanStatusFilter]);

  const hasActiveLoanFilters =
    activeLoanSearch.trim() !== '' || activeLoanStatusFilter !== 'all';

  const totalActiveLoanPages = Math.max(
    1,
    Math.ceil(filteredActiveLoans.length / activeLoansPageSize),
  );
  const currentActiveLoansPage = Math.min(
    activeLoansPage,
    totalActiveLoanPages,
  );
  const paginatedActiveLoans = filteredActiveLoans.slice(
    (currentActiveLoansPage - 1) * activeLoansPageSize,
    currentActiveLoansPage * activeLoansPageSize,
  );

  useEffect(() => {
    if (activeLoansPage > totalActiveLoanPages) {
      setActiveLoansPage(totalActiveLoanPages);
    }
  }, [activeLoansPage, totalActiveLoanPages]);

  function handleExportActiveLoans() {
    if (filteredActiveLoans.length === 0) {
      return;
    }

    const todayDate = utcCalendarDate();

    const filename = downloadCsv(
      'active-loans',
      [
        'Book Title',
        'Book ID',
        'Accession No.',
        'Barcode',
        'Member Name',
        'Member Code',
        'Member Email',
        'Issue Date',
        'Due Date',
        'Status',
        'Days Overdue',
        'Renewal Count',
      ],
      filteredActiveLoans.map((loan) => {
        const dueDate = loan.due_date.slice(0, 10);
        const isOverdue = dueDate < todayDate;

        return [
          loan.book_copy.book?.title,
          loan.book_copy.book?.book_code,
          loan.book_copy.accession_number,
          loan.book_copy.barcode,
          loan.member.profile.full_name,
          loan.member.member_code,
          loan.member.profile.email,
          loan.issued_at.slice(0, 10),
          dueDate,
          isOverdue ? 'Overdue' : 'Active',
          isOverdue ? calendarDaysBetween(dueDate, todayDate) : 0,
          loan.renewal_count,
        ];
      }),
    );

    setError('');
    setSuccess(
      `Exported ${filteredActiveLoans.length} active loan${
        filteredActiveLoans.length === 1 ? '' : 's'
      } to CSV (${filename}).`,
    );

    void createAuditLog({
      action: 'export_csv',
      entity_type: 'loan',
      entity_id: null,
      details: {
        filename,
        row_count: filteredActiveLoans.length,
        filters: {
          search: activeLoanSearch.trim(),
          status: activeLoanStatusFilter,
        },
      },
    });
  }

  const memberActiveLoansCount = selectedMember
    ? activeLoans.filter(
        (l) => l.member_id === selectedMember.member?.id
      ).length
    : 0;
  const borrowLimit =
    selectedMember?.member?.membership_type === 'student'
      ? librarySettings?.student_borrow_limit
      : selectedMember?.member?.membership_type === 'faculty'
        ? librarySettings?.faculty_borrow_limit
        : selectedMember?.member?.max_books ?? 0;
  const isEligible =
    !!selectedMember?.member?.is_active &&
    borrowLimit !== undefined &&
    memberActiveLoansCount < borrowLimit;

  useEffect(() => {
    if (selectedMember && isEligible) {
      copySearchInputRef.current?.focus({ preventScroll: true });
    }
  }, [selectedMember, isEligible]);

  useEffect(() => {
    if (!selectedMember && shouldFocusMemberSearchRef.current) {
      shouldFocusMemberSearchRef.current = false;
      memberSearchInputRef.current?.focus({ preventScroll: true });
    }
  }, [selectedMember]);
  const handleIssue = async (e: FormEvent) => {
    e.preventDefault();
    if (
      isStaff ||
      processing ||
      !selectedMember?.member ||
      !selectedCopy ||
      !currentUser
    ) {
      return;
    }
    setProcessing(true);
    setError('');
    setSuccess('');
    try {
      await issueBook(
        selectedMember.member.id,
        selectedCopy.copy.id,
        dueDate
      );
      setSuccess(
        `Successfully issued "${selectedCopy.book.title}" to ${selectedMember.full_name}.`
      );
      setSelectedMember(null);
      setSelectedCopy(null);
      setMemberSearch('');
      setCopySearch('');
      shouldFocusMemberSearchRef.current = true;
      await loadData();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Failed to issue book'
      );
    } finally {
      setProcessing(false);
    }
  };
  // Open the return dialog.
// Open the return dialog.
const handleReturn = (loan: LoanWithDetails) => {
  if (!currentUser || isStaff) return;

  setReturnLoan(loan);
  setReturnCondition('good');
  setReturnResolution(null);
  setLibrarianCharge('');
  setReplacementVerified(false);
  setReplacementAccession('');
  setReplacementBarcode('');
  setReplacementLocation(loan.book_copy.location ?? '');
  setReplacementPriceInput(
    String(loan.book_copy.replacement_price ?? 0)
  );
  setError('');
  setSuccess('');
};

  const maxRenewals = librarySettings?.max_renewals ?? null;

  const isRenewalLimitReached = (loan: LoanWithDetails): boolean =>
    maxRenewals !== null && loan.renewal_count >= maxRenewals;

  const renewalLimitReason = (
    loan: LoanWithDetails
  ): string | undefined =>
    isRenewalLimitReached(loan)
      ? `Maximum renewal limit reached (${loan.renewal_count} of ${maxRenewals} renewals used)`
      : undefined;

  const handleRenew = (loan: LoanWithDetails) => {
    if (!currentUser) return;
    if (isRenewalLimitReached(loan)) {
      setError(
        `This loan has reached the maximum renewal limit (${loan.renewal_count} of ${maxRenewals} renewals used) and cannot be renewed again.`
      );
      return;
    }

    setRenewLoan(loan);
    const nextDue = new Date(loan.due_date);
    nextDue.setUTCDate(nextDue.getUTCDate() + 1);
    const iso = `${nextDue.getUTCFullYear()}-${String(
      nextDue.getUTCMonth() + 1,
    ).padStart(2, '0')}-${String(nextDue.getUTCDate()).padStart(2, '0')}`;
    setRenewDueDate(iso);
    setError('');
    setSuccess('');
  };

  /*
   * The 50% value is ONLY a reference for the librarian.
   *
   * The actual amount for minor damage is entered manually
   * by the librarian.
   */
  const getBookReferencePrice = (
    loan: LoanWithDetails
  ): number => {
    return Number(
      loan.book_copy.replacement_price ?? 0
    );
  };
  const getMinorDamageReference = (
    loan: LoanWithDetails
  ): number => {
    const price = getBookReferencePrice(loan);
    return Math.round(price * 0.5 * 100) / 100;
  };
  const requiresResolution =
    returnCondition === 'major_damage' ||
    returnCondition === 'lost';
  const requiresLibrarianAmount =
    returnCondition === 'minor_damage' ||
    (
      requiresResolution &&
      returnResolution === 'charge'
    );
  const enteredChargeAmount = Number(librarianCharge);
  const hasValidLibrarianAmount =
    librarianCharge.trim() !== '' &&
    Number.isFinite(enteredChargeAmount) &&
    enteredChargeAmount > 0;
  const requiresReplacementVerification =
    requiresResolution && returnResolution === 'replace';
  const enteredReplacementPrice = Number(replacementPriceInput);
  const hasValidReplacementDetails =
    !requiresReplacementVerification ||
    (replacementVerified &&
      replacementAccession.trim() !== '' &&
      (replacementPriceInput.trim() === '' ||
        (Number.isFinite(enteredReplacementPrice) &&
          enteredReplacementPrice >= 0)));
  const canConfirmReturn =
    !processing &&
    returnLoan !== null &&
    (!requiresResolution || returnResolution !== null) &&
    (!requiresLibrarianAmount || hasValidLibrarianAmount) &&
    hasValidReplacementDetails;
  const confirmReturn = async () => {
    if (!returnLoan || !currentUser || isStaff) return;
    if (
      requiresResolution &&
      !returnResolution
    ) {
      setError(
        'Please choose Replace or Charge before processing the return.'
      );
      return;
    }
    if (
      requiresLibrarianAmount &&
      !hasValidLibrarianAmount
    ) {
      setError('Please enter a valid amount decided by the librarian.');
      return;
    }
    if (requiresReplacementVerification) {
      if (!replacementVerified) {
        setError(
          'Please confirm that the replacement copy has been received and verified.'
        );
        return;
      }
      if (replacementAccession.trim() === '') {
        setError('Please enter the replacement copy accession number.');
        return;
      }
      if (
        replacementPriceInput.trim() !== '' &&
        !(Number.isFinite(enteredReplacementPrice) &&
          enteredReplacementPrice >= 0)
      ) {
        setError('Replacement price must be zero or greater.');
        return;
      }
    }
    setProcessing(true);
    setError('');
    setSuccess('');
    try {
      const result = await returnBookWithCondition(
        returnLoan.id,
        returnCondition,
        returnResolution ?? undefined,
        requiresLibrarianAmount
          ? enteredChargeAmount
          : undefined
      );
      const resultRecord =
        result &&
        typeof result === 'object'
          ? (result as Record<string, unknown>)
          : null;
      const returnedFineAmount =
        typeof resultRecord?.fine_amount === 'number'
          ? resultRecord.fine_amount
          : 0;
      // Replacement verification: the return above has already closed
      // the loan; now register the verified replacement copy.
      let replacementCopyCreated = false;
      let replacementCopyError: string | null = null;
      if (requiresReplacementVerification) {
        try {
          const replacementCopy = await createBookCopy(
            returnLoan.book_copy.book_id,
            {
              accession_number: replacementAccession.trim(),
              barcode: replacementBarcode.trim() || null,
              status: 'available',
              condition: 'new',
              replacement_price:
                replacementPriceInput.trim() === ''
                  ? getBookReferencePrice(returnLoan)
                  : enteredReplacementPrice,
              location: replacementLocation.trim() || null,
              acquired_date: utcCalendarDate(),
            },
          );
          replacementCopyCreated = true;

          await createAuditLog({
            action: 'verify_replacement_copy',
            entity_type: 'book_copy',
            entity_id: replacementCopy.id,
            details: {
              loan_id: returnLoan.id,
              book_id: returnLoan.book_copy.book_id,
              condition: returnCondition,
              replaced_copy_id: returnLoan.book_copy.id,
              replacement_accession_number:
                replacementCopy.accession_number,
              replacement_barcode: replacementCopy.barcode,
              replacement_price: replacementCopy.replacement_price,
              location: replacementCopy.location,
            },
          });
        } catch (cause) {
          replacementCopyError =
            cause instanceof Error
              ? cause.message
              : 'Failed to create the replacement copy.';
          void createAuditLog({
            action: 'replacement_copy_pending',
            entity_type: 'loan',
            entity_id: returnLoan.id,
            details: {
              condition: returnCondition,
              replaced_copy_id: returnLoan.book_copy.id,
              attempted_accession_number:
                replacementAccession.trim(),
              error: replacementCopyError,
            },
          });
        }
      }
      if (replacementCopyCreated) {
        setSuccess(
          `Book return processed. Replacement copy ${replacementAccession.trim()} verified and added to the catalog as available.`,
        );
      } else if (
        requiresReplacementVerification &&
        replacementCopyError
      ) {
        setError(
          `Return processed, but the replacement copy could not be created: ${replacementCopyError} Add it from Books > Copies for this title.`,
        );
      } else if (returnCondition === 'minor_damage') {
        setSuccess(
          `Book return processed. Librarian-assessed amount: ₹${enteredChargeAmount.toFixed(
            2
          )}.`
        );
      } else if (
        requiresResolution &&
        returnResolution === 'charge'
      ) {
        setSuccess(
          `Book return processed. Librarian-assessed charge: ₹${enteredChargeAmount.toFixed(
            2
          )}.`
        );
      } else if (returnedFineAmount > 0) {
        setSuccess(
          `Book returned successfully. Recorded amount: ₹${Number(
            returnedFineAmount
          ).toFixed(2)}.`
        );
      } else if (
        returnCondition === 'good'
      ) {
        setSuccess(
          'Book returned successfully. No condition-related charge.'
        );
      } else if (
        returnCondition === 'major_damage' &&
        returnResolution === 'replace'
      ) {
        setSuccess(
          'Return processed with replacement resolution.'
        );
      } else if (
        returnCondition === 'lost' &&
        returnResolution === 'replace'
      ) {
        setSuccess(
          'Lost book recorded with replacement resolution.'
        );
      } else {
        setSuccess(
          'Book return processed successfully.'
        );
      }
      setReturnLoan(null);
      setReturnCondition('good');
      setReturnResolution(null);
      setLibrarianCharge('');
      setReplacementVerified(false);
      setReplacementAccession('');
      setReplacementBarcode('');
      setReplacementLocation('');
      setReplacementPriceInput('');
      await loadData();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Failed to return book'
      );
    } finally {
      setProcessing(false);
    }
  };
  if (loading && members.length === 0) {
    return (
      <Card>
        <CardBody className="p-0">
          <TableSkeleton rows={6} columns={5} />
        </CardBody>
      </Card>
    );
  }

  const canAccessCirculation =
    currentUser != null &&
    (canManageCirculation(currentUser.role) || isStaff);
  if (!currentUser || !canAccessCirculation) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <EmptyState
          icon={AlertTriangle}
          title="Access Denied"
          description="You do not have permission to access the circulation module."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink-primary sm:text-3xl">
            Issue & Return
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Handle book circulation — issue and return transactions.
          </p>
        </div>
      </div>
      {error && (
        <Feedback
          tone="error"
          message={error}
          onDismiss={() => setError('')}
        />
      )}
      {success && (
        <Feedback
          tone="success"
          message={success}
          onDismiss={() => setSuccess('')}
        />
      )}
      <div className="flex gap-6 border-b border-line">
        {!isStaff && (
          <button
            className={`pb-3 text-sm transition-colors duration-150 ease-ui border-b-2 ${
              activeTab === 'issue'
                ? 'border-brand-primary font-semibold text-brand-primary'
                : 'border-transparent font-medium text-ink-secondary hover:text-brand-primary'
            }`}
            onClick={() => setActiveTabState('issue')}
          >
            Issue Book
          </button>
        )}
        <button
          className={`pb-3 text-sm transition-colors duration-150 ease-ui border-b-2 ${
            activeTab === 'return'
              ? 'border-brand-primary font-semibold text-brand-primary'
              : 'border-transparent font-medium text-ink-secondary hover:text-brand-primary'
          }`}
          onClick={() => setActiveTabState('return')}
        >
          Return Book / Active Loans
        </button>
        <button
          className={`pb-3 text-sm transition-colors duration-150 ease-ui border-b-2 ${
            activeTab === 'history'
              ? 'border-brand-primary font-semibold text-brand-primary'
              : 'border-transparent font-medium text-ink-secondary hover:text-brand-primary'
          }`}
          onClick={() => setActiveTabState('history')}
        >
          Loan History
        </button>
      </div>
      {activeTab === 'issue' && (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Member Selection */}
          <Card>
            <CardHeader
              title="1. Select Member"
              action={
                <UserIcon className="h-5 w-5 text-gray-400" />
              }
            />
            <CardBody>
              {!selectedMember ? (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Search Member
                    </label>
                    <div className="relative">
                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                        <Search className="h-4 w-4 text-gray-400" />
                      </div>
                      <button
                        type="button"
                        className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400 hover:text-brand-primary"
                        onClick={() => {
                          setMemberSearch('');
                          setShowMemberScanner(true);
                        }}
                        aria-label="Scan member ID card"
                        disabled={selectedMember != null}
                      >
                        <Camera className="h-4 w-4" />
                      </button>
                      <input
                        type="text"
                        className="input pl-10 pr-10"
                        placeholder="Name, email, member code..."
                        value={memberSearch}
                        ref={memberSearchInputRef}
                        onChange={(e) =>
                          setMemberSearch(e.target.value)
                        }
                        onKeyDown={handleMemberScan}
                      />
                    </div>
                  </div>
                  {memberSearch && (
                    <div className="mt-2 divide-y rounded-md border border-gray-200 shadow-sm overflow-hidden">
                      {filteredMembers.length > 0 ? (
                        filteredMembers.map((m) => (
                          <button
                            key={m.id}
                            className="w-full flex items-center justify-between p-3 hover:bg-gray-50 text-left transition-colors"
                            onClick={() => {
                              setSelectedMember(m);
                              setMemberSearch('');
                            }}
                          >
                            <div>
                              <p className="font-medium text-sm text-primary-900">
                                {m.full_name}
                              </p>
                              <p className="text-xs text-gray-500">
                                {m.member?.member_code} • {m.email}
                              </p>
                            </div>
                            <Badge
                              tone={
                                m.member?.is_active
                                  ? 'success'
                                  : 'error'
                              }
                            >
                              {m.member?.is_active
                                ? 'Active'
                                : 'Inactive'}
                            </Badge>
                          </button>
                        ))
                      ) : (
                        <p className="p-3 text-sm text-gray-500 text-center">
                          No members found
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-start justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
                    <div>
                      <h4 className="font-medium text-primary-900">
                        {selectedMember.full_name}
                      </h4>
                      <p className="text-sm text-gray-600 mb-2">
                        {selectedMember.member?.member_code} •{' '}
                        {selectedMember.member?.membership_type}
                      </p>
                      <div className="flex flex-wrap gap-2 text-xs mt-2">
                        <Badge
                          tone={
                            selectedMember.member?.is_active
                              ? 'success'
                              : 'error'
                          }
                        >
                          {selectedMember.member?.is_active
                            ? 'Account Active'
                            : 'Account Inactive'}
                        </Badge>
                        <Badge
                          tone={
                            borrowLimit !== undefined &&
                            memberActiveLoansCount >= borrowLimit
                              ? 'error'
                              : 'success'
                          }
                        >
                          {memberActiveLoansCount} /{' '}
                          {borrowLimit ?? '—'} Books
                          Borrowed
                        </Badge>
                      </div>
                    </div>
                    <button
                      onClick={() => setSelectedMember(null)}
                      className="text-gray-400 hover:text-gray-600"
                      aria-label="Change member"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  {!isEligible && (
                    <div className="flex items-center gap-2 rounded-md border border-status-overdue-text/25 bg-status-overdue-bg p-3 text-sm text-status-overdue-text">
                      <AlertTriangle className="h-4 w-4" />
                      <span>
                        This member is not eligible to borrow more books.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </CardBody>
          </Card>
          {/* Book Selection */}
          <Card>
            <CardHeader
              title="2. Select Book Copy"
              action={
                <BookOpen className="h-5 w-5 text-gray-400" />
              }
            />
            <CardBody>
              {!selectedCopy ? (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Search Available Copies
                    </label>
                    <div className="relative">
                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                        <Search className="h-4 w-4 text-gray-400" />
                      </div>
                      <button
                        type="button"
                        className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400 hover:text-brand-primary"
                        onClick={() => {
                          setCopySearch('');
                          setShowCopyScanner(true);
                        }}
                        aria-label="Scan book copy barcode"
                        disabled={!selectedMember || !isEligible}
                      >
                        <Camera className="h-4 w-4" />
                      </button>
                      <input
                        type="text"
                        className="input pl-10 pr-10"
                        placeholder="Scan ISBN / Book ID or search..."
                        value={copySearch}
                        ref={copySearchInputRef}
                        onChange={(e) =>
                          setCopySearch(e.target.value)
                        }
                        onKeyDown={handleCopyScan}
                        disabled={!selectedMember || !isEligible}
                      />
                    </div>
                  </div>
                  {copySearch && (
                    <div className="mt-2 divide-y rounded-md border border-gray-200 shadow-sm overflow-hidden">
                      {availableCopies.length > 0 ? (
                        availableCopies.map((item) => (
                          <button
                            key={item.copy.id}
                            className="w-full flex items-center justify-between p-3 hover:bg-gray-50 text-left transition-colors"
                            onClick={() => {
                              setSelectedCopy(item);
                              setCopySearch('');
                            }}
                          >
                            <div>
                              <p className="font-medium text-sm text-primary-900 truncate max-w-[200px]">
                                {item.book.title}
                              </p>
                              <p className="text-xs text-gray-500">
                                Acc No: {item.copy.accession_number}
                              </p>
                            </div>
                            {item.copy.status === 'reserved' ? (
                              <Badge tone="warning">Held</Badge>
                            ) : (
                              <Badge tone="success">Available</Badge>
                            )}
                          </button>
                        ))
                      ) : (
                        <p className="p-3 text-sm text-gray-500 text-center">
                          No available copies found
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-start justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
                    <div>
                      <h4 className="font-medium text-primary-900">
                        {selectedCopy.book.title}
                      </h4>
                      <p className="text-sm text-gray-600 mb-2">
                        Accession No:{' '}
                        {selectedCopy.copy.accession_number}
                      </p>
                      <div className="flex flex-wrap gap-2 text-xs mt-2">
                        {selectedCopy.copy.status === 'reserved' ? (
                          <Badge tone="warning">Held for pickup</Badge>
                        ) : (
                          <Badge tone="success">Available</Badge>
                        )}
                        <Badge tone="primary">
                          Condition: {selectedCopy.copy.condition}
                        </Badge>
                      </div>
                      {selectedCopyHeldForAnotherMember &&
                        selectedCopyHold && (
                            <div
                              className="mt-3 flex items-center gap-2 rounded-md border border-status-reserved-text/25 bg-status-reserved-bg p-3 text-sm text-status-reserved-text"
                              role="status"
                            >
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <span>
                              This copy is held for{' '}
                              {
                                selectedCopyHold.member.profile
                                  .full_name
                              }
                              {selectedCopyHold.expires_at
                                ? ` until ${selectedCopyHold.expires_at.slice(0, 10)}`
                                : ''}
                              . You can issue it to another member, but
                              please notify the reserver.
                            </span>
                          </div>
                        )}
                      {selectedCopyHold &&
                        selectedMember?.member &&
                        selectedCopyHold.member_id ===
                          selectedMember.member.id && (
                          <p className="mt-3 text-sm text-success-700">
                            This copy is held for the selected member
                            and issuing it will fulfill their reservation.
                          </p>
                        )}
                    </div>
                    <button
                      onClick={() => setSelectedCopy(null)}
                      className="text-gray-400 hover:text-gray-600"
                      aria-label="Change book"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
          {/* Issue Action */}
          <div className="md:col-span-2">
            <Card>
              <CardBody>
                <form
                  onSubmit={handleIssue}
                  className="flex flex-col sm:flex-row items-end justify-between gap-4"
                >
                  <div className="w-full sm:w-auto flex-1">
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Due Date
                    </label>
                    <div className="relative max-w-sm">
                      <input
                        type="date"
                        className="input w-full pr-11"
                        required
                        min={utcCalendarDate()}

                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        disabled={
                          !selectedMember ||
                          !selectedCopy ||
                          !isEligible
                        }
                      />
                    </div>
                  </div>
                  <Button
                    type="submit"
                    disabled={
                      !selectedMember ||
                      !selectedCopy ||
                      !isEligible
                    }
                    loading={processing}
                    className="w-full sm:w-auto"
                  >
                    Issue Book
                  </Button>
                </form>
              </CardBody>
            </Card>
          </div>
        </div>
      )}
      {activeTab === 'return' && (
        <Card>
          <CardHeader
            title="Active Loans"
            subtitle={
              hasActiveLoanFilters
                ? `${filteredActiveLoans.length} of ${activeLoans.length} active loans`
                : `${activeLoans.length} active loans`
            }
            action={
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleExportActiveLoans}
                disabled={filteredActiveLoans.length === 0}
              >
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
            }
          />
          <CardBody className="p-0">
            <div className="flex flex-col gap-3 border-b border-gray-100 p-5 sm:flex-row">
              <div className="relative flex-1">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                  <Search className="h-4 w-4 text-gray-400" />
                </div>
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400 hover:text-brand-primary"
                  onClick={() => {
                    setActiveLoanSearch('');
                    setShowReturnScanner(true);
                  }}
                  aria-label="Scan loan barcode / member ID"
                >
                  <Camera className="h-4 w-4" />
                </button>
                <input
                  type="text"
                  className="input pl-10 pr-10"
                  placeholder="Search by book title, accession no., member name or code..."
                  value={activeLoanSearch}
                  onChange={(e) => {
                    setActiveLoanSearch(e.target.value);
                    setActiveLoansPage(1);
                  }}
                  onKeyDown={handleReturnScan}
                  aria-label="Search active loans"
                />
              </div>
              <select
                className="input sm:w-48"
                value={activeLoanStatusFilter}
                onChange={(e) => {
                  setActiveLoanStatusFilter(
                    e.target.value as 'all' | 'active' | 'overdue',
                  );
                  setActiveLoansPage(1);
                }}
                aria-label="Filter active loans by status"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>
            {activeLoans.length === 0 ? (
              <EmptyState
                icon={CheckCircle}
                title="No active loans"
                description="All issued books have been returned."
              />
            ) : filteredActiveLoans.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No matching loans"
                description="Try a different search term or status filter."
              />
            ) : (
              <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-sm">
                  <thead className="sticky top-0 z-10 border-y border-line bg-surface-workspace text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                    <tr>
                      <th className="px-5 py-3">Book</th>
                      <th className="px-5 py-3">Member</th>
                      <th className="px-5 py-3">Issue Date</th>
                      <th className="px-5 py-3">Due Date</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Renewals</th>
                      <th className="px-5 py-3 text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface-elevated">
                    {paginatedActiveLoans.map((loan) => {
                      const todayDate = utcCalendarDate();
                      const isOverdue =
                        loan.due_date.slice(0, 10) <
                        todayDate;
                      return (
                        <tr
                          key={loan.id}
                          className="transition-surface hover:bg-surface-card"
                        >
                          <td className="px-5 py-4">
                            <p className="font-medium text-primary-900">
                              {loan.book_copy.book?.title}
                            </p>
                            <p className="mt-0.5 text-xs text-gray-500">
                              Acc: {loan.book_copy.accession_number}
                            </p>
                          </td>
                          <td className="px-5 py-4">
                            <p className="font-medium text-gray-900">
                              {loan.member.profile.full_name}
                            </p>
                            <p className="text-xs text-gray-500">
                              {loan.member.member_code}
                            </p>
                          </td>
                          <td className="tabular-data px-5 py-4 text-gray-600">
                            {loan.issued_at.slice(0, 10)}
                          </td>
                          <td
                            className={`tabular-data px-5 py-4 ${
                              isOverdue
                                ? 'text-status-overdue-text font-medium'
                                : 'text-gray-600'
                            }`}
                          >
                            {loan.due_date.slice(0, 10)}
                            {isOverdue && (
                              <p className="text-xs text-status-overdue-text mt-1">
                                Overdue by{' '}
                                {calendarDaysBetween(
                                  loan.due_date.slice(0, 10),
                                  todayDate,
                                )}{' '}
                                days
                              </p>
                            )}
                          </td>
                          <td className="px-5 py-4">
                            <Badge
                              tone={
                                isOverdue
                                  ? 'error'
                                  : 'accent'
                              }
                            >
                              {isOverdue
                                ? 'Overdue'
                                : 'Active'}
                            </Badge>
                          </td>
                          <td className="tabular-data px-5 py-4">
                            <span
                              className={
                                isRenewalLimitReached(loan)
                                  ? 'font-medium text-brand-secondary'
                                  : 'text-gray-600'
                              }
                            >
                              {loan.renewal_count}
                              {maxRenewals !== null
                                ? ` / ${maxRenewals}`
                                : ''}
                            </span>
                            {isRenewalLimitReached(loan) && (
                              <p className="mt-0.5 text-xs text-brand-secondary">
                                Limit reached
                              </p>
                            )}
                          </td>
                          <td className="px-5 py-4 text-right">
                            <div className="flex justify-end gap-2">
                              {canRenew && (
                                <Button
                                  size="sm"
                                  onClick={() => handleRenew(loan)}
                                  disabled={
                                    processing ||
                                    isRenewalLimitReached(loan)
                                  }
                                  title={renewalLimitReason(loan)}
                                  aria-label={
                                    renewalLimitReason(loan)
                                      ? `Renew unavailable: ${renewalLimitReason(
                                          loan,
                                        )}`
                                      : undefined
                                  }
                                >
                                  Renew
                                </Button>
                              )}
                              {!isStaff && (
                                <Button
                                  size="sm"
                                  onClick={() => handleReturn(loan)}
                                  disabled={processing}
                                >
                                  Process Return
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filteredActiveLoans.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-5 py-4">
                  <p className="text-sm text-gray-500">
                    Showing {(currentActiveLoansPage - 1) * activeLoansPageSize + 1}–
                    {Math.min(
                      currentActiveLoansPage * activeLoansPageSize,
                      filteredActiveLoans.length,
                    )}{' '}
                    of {filteredActiveLoans.length} results
                  </p>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-sm text-gray-600">
                      Rows per page
                      <select
                        className="input w-auto"
                        value={activeLoansPageSize}
                        onChange={(e) => {
                          setActiveLoansPageSize(
                            Number(e.target.value) as ActiveLoansPageSize,
                          );
                          setActiveLoansPage(1);
                        }}
                        aria-label="Rows per page"
                      >
                        {ACTIVE_LOANS_PAGE_SIZE_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setActiveLoansPage((page) =>
                          Math.max(1, page - 1),
                        )
                      }
                      disabled={processing || currentActiveLoansPage <= 1}
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Button>
                    <span className="text-sm text-gray-600">
                      Page {currentActiveLoansPage} of {totalActiveLoanPages}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setActiveLoansPage((page) =>
                          Math.min(totalActiveLoanPages, page + 1),
                        )
                      }
                      disabled={
                        processing ||
                        currentActiveLoansPage >= totalActiveLoanPages
                      }
                      aria-label="Next page"
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
              </>
            )}
          </CardBody>
        </Card>
      )}
      {activeTab === 'history' && (
        <Card>
          <CardHeader
            title="Loan History"
            subtitle={`${filteredLoanHistory.length} of ${loanHistory.length} loans (most recent 100)`}
          />
          <CardBody className="p-0">
            <div className="flex flex-col gap-3 border-b border-gray-100 p-5 sm:flex-row">
              <div className="relative flex-1">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                  <Search className="h-4 w-4 text-gray-400" />
                </div>
                <input
                  type="text"
                  className="input pl-10"
                  placeholder="Search by book title, accession no., member name or code..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  aria-label="Search loan history"
                />
              </div>
              <select
                className="input sm:w-48"
                value={historyStatusFilter}
                onChange={(e) =>
                  setHistoryStatusFilter(
                    e.target.value as 'all' | 'returned' | 'lost'
                  )
                }
                aria-label="Filter loan history by status"
              >
                <option value="all">All statuses</option>
                <option value="returned">Returned</option>
                <option value="lost">Lost</option>
              </select>
            </div>
            {loanHistory.length === 0 ? (
              <EmptyState
                icon={History}
                title="No loan history yet"
                description="Returned and lost loans will appear here."
              />
            ) : filteredLoanHistory.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No matching loans"
                description="Try a different search term or status filter."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-sm">
                  <thead className="sticky top-0 z-10 border-y border-line bg-surface-workspace text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                    <tr>
                      <th className="px-5 py-3">Book</th>
                      <th className="px-5 py-3">Member</th>
                      <th className="px-5 py-3">Issue Date</th>
                      <th className="px-5 py-3">Due Date</th>
                      <th className="px-5 py-3">Returned Date</th>
                      <th className="px-5 py-3">Renewals</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface-elevated">
                    {filteredLoanHistory.map((loan) => (
                      <tr key={loan.id} className="transition-surface hover:bg-surface-card">
                        <td className="px-5 py-4">
                          <p className="font-medium text-primary-900">
                            {loan.book_copy.book.title}
                          </p>
                          <p className="mt-0.5 text-xs text-gray-500">
                            Acc: {loan.book_copy.accession_number}
                          </p>
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-medium text-gray-900">
                            {loan.member.profile.full_name}
                          </p>
                          <p className="text-xs text-gray-500">
                            {loan.member.member_code}
                          </p>
                        </td>
                        <td className="tabular-data px-5 py-4 text-gray-600">
                          {loan.issued_at.slice(0, 10)}
                        </td>
                        <td className="tabular-data px-5 py-4 text-gray-600">
                          {loan.due_date.slice(0, 10)}
                        </td>
                        <td className="px-5 py-4 text-gray-600">
                          {loan.returned_at
                            ? loan.returned_at.slice(0, 10)
                            : '—'}
                        </td>
                        <td className="tabular-data px-5 py-4 text-gray-600">
                          {loan.renewal_count}
                        </td>
                        <td className="px-5 py-4">
                          <Badge
                            tone={
                              loan.status === 'lost' ? 'error' : 'success'
                            }
                          >
                            {loan.status === 'lost' ? 'Lost' : 'Returned'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      )}
      {/* Renew Book Dialog */}
{renewLoan && (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <div
      ref={renewDialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="renew-loan-dialog-title"
      tabIndex={-1}
      className="w-full max-w-md rounded-xl bg-white shadow-xl"
    >
      <div className="flex items-start justify-between border-b border-gray-200 p-5">
        <div>
          <h3 id="renew-loan-dialog-title" className="text-lg font-semibold text-primary-900">
            Renew Book
          </h3>
          <p className="mt-1 text-sm text-gray-500">
            {renewLoan.book_copy.book?.title}
          </p>
          <p className="text-xs text-gray-500">
            Accession No: {renewLoan.book_copy.accession_number}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRenewLoan(null)}
          className="text-gray-400 hover:text-gray-600 min-h-[44px] min-w-[44px]"
          disabled={processing}
          aria-label="Close renewal dialog"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-5 p-5">
        <div>
          <label className="block text-sm font-medium text-gray-700">
            Current Due Date
          </label>
          <p className="mt-1 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">
            {renewLoan.due_date.slice(0, 10)}
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700">
            Renewals Used
          </label>
          <p
            className={`mt-1 rounded-lg px-3 py-2 text-sm ${
              isRenewalLimitReached(renewLoan)
    ? 'bg-surface-bone font-medium text-brand-secondary'
    : 'bg-gray-50 text-gray-700'
            }`}
          >
            {renewLoan.renewal_count}
            {maxRenewals !== null ? ` of ${maxRenewals} allowed` : ''}
            {isRenewalLimitReached(renewLoan)
              ? ' — maximum renewal limit reached'
              : ''}
          </p>
        </div>

        {isRenewalLimitReached(renewLoan) && (
          <div
            className="flex items-center gap-2 rounded-md border border-brand-primary/20 bg-surface-bone p-3 text-sm text-brand-secondary"
            role="status"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              This loan has reached the maximum renewal limit and
              cannot be renewed again. Process the return instead.
            </span>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700">
            New Due Date <span className="text-error-600">*</span>
          </label>

          <input
            type="date"
            className="input mt-1"
            value={renewDueDate}
            min={(() => {
              const date = new Date(
                `${renewLoan.due_date.slice(0, 10)}T00:00:00`
              );
              date.setDate(date.getDate() + 1);
              return `${date.getFullYear()}-${String(
                date.getMonth() + 1
              ).padStart(2, '0')}-${String(
                date.getDate()
              ).padStart(2, '0')}`;
            })()}
            onChange={(e) => setRenewDueDate(e.target.value)}
            disabled={processing || isRenewalLimitReached(renewLoan)}
          />
          <p className="mt-1 text-xs text-gray-500">
            Select a date after the current due date.
          </p>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            variant="secondary"
            onClick={() => setRenewLoan(null)}
            disabled={processing}
          >
            Cancel
          </Button>

          <Button
            onClick={async () => {
              if (!renewLoan || !renewDueDate) return;
              if (isRenewalLimitReached(renewLoan)) {
                setError(
                  `This loan has reached the maximum renewal limit (${renewLoan.renewal_count} of ${maxRenewals} renewals used) and cannot be renewed again.`,
                );
                return;
              }

              setProcessing(true);
              setError('');
              setSuccess('');

              try {
                const result = await renewBook(
                  renewLoan.id,
                  renewDueDate
                );

                await loadData();

                const resultRecord =
                  result &&
                  typeof result === 'object'
                    ? (result as Record<string, unknown>)
                    : null;

                const renewalCount =
                  typeof resultRecord?.renewal_count === 'number'
                    ? resultRecord.renewal_count
                    : null;

                const maxRenewals =
                  typeof resultRecord?.max_renewals === 'number'
                    ? resultRecord.max_renewals
                    : librarySettings?.max_renewals ?? null;

                setRenewLoan(null);
                setRenewDueDate('');

                setSuccess(
                  renewalCount !== null &&
                  maxRenewals !== null
                    ? `Book renewed successfully. New due date: ${renewDueDate} (${renewalCount}/${maxRenewals} renewals used).`
                    : `Book renewed successfully. New due date: ${renewDueDate}.`
                );
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : 'Failed to renew book.'
                );
              } finally {
                setProcessing(false);
              }
            }}
            disabled={
              processing ||
              !renewDueDate ||
              isRenewalLimitReached(renewLoan)
            }
            title={renewalLimitReason(renewLoan)}
          >
            {processing ? 'Renewing...' : 'Confirm Renewal'}
          </Button>
        </div>
      </div>
    </div>
  </div>
)}
      {/* Return Condition Dialog */}
      {!isStaff && returnLoan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            ref={returnDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="return-loan-dialog-title"
            tabIndex={-1}
            className="flex w-full max-w-lg max-h-[90vh] flex-col rounded-xl bg-white shadow-xl"
          >
            <div className="flex items-start justify-between border-b border-gray-200 p-5">
              <div>
                <h3 id="return-loan-dialog-title" className="text-lg font-semibold text-primary-900">
                  Process Book Return
                </h3>
                <p className="mt-1 text-sm text-gray-500">
                  {returnLoan.book_copy.book?.title}
                </p>
                <p className="text-xs text-gray-500">
                  Accession No:{' '}
                  {returnLoan.book_copy.accession_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReturnLoan(null)}
                className="text-gray-400 hover:text-gray-600 min-h-[44px] min-w-[44px]"
                disabled={processing}
                aria-label="Close return dialog"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Condition */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Book Condition{' '}
                  <span className="text-error-600">*</span>
                </label>
                <select
                  className="input"
                  value={returnCondition}
                  onChange={(e) => {
                    const value =
                      e.target.value as ReturnCondition;
                    setReturnCondition(value);
                    if (
                      value !== 'major_damage' &&
                      value !== 'lost'
                    ) {
                      setReturnResolution(null);
                    }
                    setLibrarianCharge('');
                  }}
                  disabled={processing}
                >
                  <option value="good">
                    Good
                  </option>
                  <option value="minor_damage">
                    Minor Damage
                  </option>
                  <option value="major_damage">
                    Major Damage
                  </option>
                  <option value="lost">
                    Lost
                  </option>
                </select>
              </div>
              {/* GOOD */}
              {returnCondition === 'good' && (
                <div className="rounded-lg border border-green-200 bg-green-50 p-4">
                  <p className="text-sm font-medium text-green-900">
                    Good condition
                  </p>
                  <p className="mt-1 text-sm text-green-800">
                    The book is returned in good condition.
                  </p>
                  <p className="mt-2 text-lg font-semibold text-green-900">
                    No condition-related charge
                  </p>
                </div>
              )}
              {/* MINOR DAMAGE */}
              {returnCondition === 'minor_damage' && (
                <div className="space-y-4">
                  <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4">
                    <p className="text-sm font-semibold text-yellow-900">
                      Minor Damage
                    </p>
                    <p className="mt-1 text-sm text-yellow-800">
                      The librarian decides the actual amount to
                      charge.
                    </p>
                    <div className="mt-3 space-y-1">
                      <div className="flex justify-between text-sm">
                        <span className="text-yellow-800">
                          Book reference price
                        </span>
                        <span className="font-medium text-yellow-900">
                          ₹
                          {getBookReferencePrice(
                            returnLoan
                          ).toFixed(2)}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-yellow-800">
                          50% reference amount
                        </span>
                        <span className="font-medium text-yellow-900">
                          ₹
                          {getMinorDamageReference(
                            returnLoan
                          ).toFixed(2)}
                        </span>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-yellow-700">
                      The 50% amount is only a reference. The
                      system will not automatically charge it.
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Amount decided by Librarian{' '}
                      <span className="text-error-600">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">
                        ₹
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        className="input pl-8"
                        placeholder="Enter amount"
                        value={librarianCharge}
                        onChange={(e) =>
                          setLibrarianCharge(
                            e.target.value
                          )
                        }
                        disabled={processing}
                      />
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      Enter the actual amount decided after
                      inspecting the damage.
                    </p>
                  </div>
                </div>
              )}
              {/* MAJOR DAMAGE / LOST */}
              {requiresResolution && (
                <div className="space-y-4">
                  <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                    <p className="text-sm font-semibold text-red-900">
                      {returnCondition === 'lost'
                        ? 'Lost Book'
                        : 'Major Damage'}
                    </p>
                    <p className="mt-1 text-sm text-red-800">
                      Choose how the issue will be resolved.
                    </p>
                    <p className="mt-2 text-xs text-red-700">
                      The system will not automatically calculate
                      a replacement charge.
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Resolution{' '}
                      <span className="text-error-600">*</span>
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      {/* REPLACE */}
                      <button
                        type="button"
                        onClick={() => {
                          setReturnResolution('replace');
                          setLibrarianCharge('');
                        }}
                        disabled={processing}
                        className={`rounded-lg border p-4 text-left transition-colors ${
                          returnResolution === 'replace'
                            ? 'border-primary-600 bg-primary-50 ring-1 ring-primary-600'
                            : 'border-gray-200 hover:border-gray-400'
                        }`}
                      >
                        <p className="font-medium text-gray-900">
                          Replace Book
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          Student provides a replacement.
                        </p>
                        <p className="mt-2 font-semibold text-gray-900">
                          No automatic charge
                        </p>
                      </button>
                      {/* CHARGE */}
                      <button
                        type="button"
                        onClick={() =>
                          setReturnResolution('charge')
                        }
                        disabled={processing}
                        className={`rounded-lg border p-4 text-left transition-colors ${
                          returnResolution === 'charge'
                            ? 'border-primary-600 bg-primary-50 ring-1 ring-primary-600'
                            : 'border-gray-200 hover:border-gray-400'
                        }`}
                      >
                        <p className="font-medium text-gray-900">
                          Charge Student
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          Librarian decides the amount.
                        </p>
                        <p className="mt-2 font-semibold text-gray-900">
                          Manual amount
                        </p>
                      </button>
                    </div>
                  </div>
                  {/* REPLACEMENT */}
                  {returnResolution === 'replace' && (
                    <div className="space-y-4 rounded-lg border border-blue-200 bg-blue-50 p-4">
                      <div>
                        <p className="text-sm font-semibold text-blue-900">
                          Replacement verification
                        </p>
                        <p className="mt-1 text-sm text-blue-800">
                          Verify the replacement copy received from
                          the student, then enter its catalog
                          details. The damaged or lost copy will be
                          closed and this new copy added as
                          available.
                        </p>
                      </div>
                      <label className="flex items-start gap-3 rounded-md border border-blue-100 bg-white p-3">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 shrink-0"
                          checked={replacementVerified}
                          onChange={(e) =>
                            setReplacementVerified(e.target.checked)
                          }
                          disabled={processing}
                        />
                        <span>
                          <span className="block text-sm font-medium text-gray-900">
                            Replacement received and verified{' '}
                            <span className="text-error-600">*</span>
                          </span>
                          <span className="mt-1 block text-xs text-gray-500">
                            Confirm the physical book was inspected
                            and matches this title.
                          </span>
                        </span>
                      </label>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            New Accession Number{' '}
                            <span className="text-error-600">*</span>
                          </label>
                          <input
                            type="text"
                            className="input"
                            placeholder="e.g. ACC-1024"
                            value={replacementAccession}
                            onChange={(e) =>
                              setReplacementAccession(e.target.value)
                            }
                            disabled={processing}
                          />
                          <p className="mt-1 text-xs text-gray-500">
                            Must be unique. Replaces:{' '}
                            {returnLoan.book_copy.accession_number}
                          </p>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Barcode
                          </label>
                          <input
                            type="text"
                            className="input"
                            placeholder="Optional"
                            value={replacementBarcode}
                            onChange={(e) =>
                              setReplacementBarcode(e.target.value)
                            }
                            disabled={processing}
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Location
                          </label>
                          <input
                            type="text"
                            className="input"
                            placeholder="Optional"
                            value={replacementLocation}
                            onChange={(e) =>
                              setReplacementLocation(e.target.value)
                            }
                            disabled={processing}
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Replacement Price
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">
                              ₹
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              className="input pl-8"
                              value={replacementPriceInput}
                              onChange={(e) =>
                                setReplacementPriceInput(
                                  e.target.value,
                                )
                              }
                              disabled={processing}
                            />
                          </div>
                          <p className="mt-1 text-xs text-gray-500">
                            Defaults to replaced copy price: ₹
                            {getBookReferencePrice(returnLoan).toFixed(2)}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                  {/* CHARGE */}
                  {returnResolution === 'charge' && (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Amount decided by Librarian{' '}
                          <span className="text-error-600">*</span>
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">
                            ₹
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className="input pl-8"
                            placeholder="Enter amount"
                            value={librarianCharge}
                            onChange={(e) =>
                              setLibrarianCharge(
                                e.target.value
                              )
                            }
                            disabled={processing}
                          />
                        </div>
                      </div>
                      <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                        <p className="text-xs text-gray-600">
                          This amount is determined by the
                          librarian. The system does not apply
                          the previous automatic 2× calculation.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {/* RETURN SUMMARY */}
              <div className="rounded-lg bg-gray-50 p-4">
                <p className="text-sm font-medium text-gray-900">
                  Return Summary
                </p>
                <div className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600">
                      Condition
                    </span>
                    <span className="font-medium text-gray-900">
                      {returnCondition === 'good'
                        ? 'Good'
                        : returnCondition === 'minor_damage'
                        ? 'Minor Damage'
                        : returnCondition === 'major_damage'
                        ? 'Major Damage'
                        : 'Lost'}
                    </span>
                  </div>
                  {returnResolution && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">
                        Resolution
                      </span>
                      <span className="font-medium text-gray-900">
                        {returnResolution === 'replace'
                          ? 'Replace'
                          : 'Charge'}
                      </span>
                    </div>
                  )}
                  {(returnCondition === 'minor_damage' ||
                    (
                      requiresResolution &&
                      returnResolution === 'charge'
                    )) &&
                    hasValidLibrarianAmount && (
                      <div className="flex justify-between">
                        <span className="text-gray-600">
                          Librarian-assessed amount
                        </span>
                        <span className="font-semibold text-gray-900">
                          ₹
                          {enteredChargeAmount.toFixed(2)}
                        </span>
                      </div>
                    )}
                </div>
                <p className="mt-3 text-xs text-gray-500">
                  Any overdue fine is handled separately and is
                  not included in the condition amount.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 justify-end gap-3 border-t border-gray-200 bg-white p-5">
              <Button
                type="button"
                onClick={() => {
                  setReturnLoan(null);
                  setReturnCondition('good');
                  setReturnResolution(null);
                  setLibrarianCharge('');
                }}
                disabled={processing}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => void confirmReturn()}
                disabled={!canConfirmReturn}
                loading={processing}
              >
                Confirm Return
              </Button>
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={showMemberScanner}
        onClose={() => setShowMemberScanner(false)}
        onScan={handleMemberScanResult}
      />

      <BarcodeScannerModal
        open={showCopyScanner}
        onClose={() => setShowCopyScanner(false)}
        onScan={handleCopyScanResult}
      />

      <BarcodeScannerModal
        open={showReturnScanner}
        onClose={() => setShowReturnScanner(false)}
        onScan={handleReturnScanResult}
      />
    </div>
  );
}
function Feedback({
  tone,
  message,
  onDismiss,
}: {
  tone: 'success' | 'error';
  message: string;
  onDismiss: () => void;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
        tone === 'success'
          ? 'border-success-200 bg-success-50 text-success-700'
          : 'border-error-200 bg-error-50 text-error-700'
      }`}
      role="status"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
