import { useState, useEffect, useMemo, type FormEvent } from 'react';
import {
  CalendarClock,
  Search,
  X,
  BookOpen,
  ListOrdered,
  Ban,
  CheckCircle2,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { useAuth } from '@/hooks/useAuth';
import {
  getAllReservations,
  getMyReservations,
  createReservation,
  cancelReservation,
} from '@/services/reservations';
import { getBooks } from '@/services/books';
import { getMembers } from '@/services/members';
import type {
  ReservationWithDetails,
  ReservationStatus,
  BookWithDetails,
  ProfileWithMember,
} from '@/types';

// ── Helpers ───────────────────────────────────────────────────

const STATUS_TONE: Record<ReservationStatus, 'warning' | 'success' | 'neutral' | 'error'> = {
  pending: 'warning',
  fulfilled: 'success',
  cancelled: 'neutral',
  expired: 'error',
};

const STATUS_LABEL: Record<ReservationStatus, string> = {
  pending: 'Pending',
  fulfilled: 'Fulfilled',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

function isManagementRole(role: string) {
  return role === 'admin' || role === 'librarian';
}

function isViewerRole(role: string) {
  return false;
}

function formatReservationDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString() : '—';
}

function ReservationPickupDetails({ r }: { r: ReservationWithDetails }) {
  if (r.status === 'pending' && r.notified_at) {
    return (
      <p className="mt-1 text-xs font-medium text-success-700">
        Ready for pickup
        {r.expires_at
          ? ` · collect by ${formatReservationDate(r.expires_at)}`
          : ''}
      </p>
    );
  }

  if (r.status === 'fulfilled' && r.fulfilled_at) {
    return (
      <p className="mt-1 text-xs text-gray-500">
        Fulfilled {formatReservationDate(r.fulfilled_at)}
      </p>
    );
  }

  if (r.status === 'pending' && r.expires_at) {
    return (
      <p className="mt-1 text-xs text-gray-500">
        Expires {formatReservationDate(r.expires_at)}
      </p>
    );
  }

  return null;
}

// ── Feedback banner ───────────────────────────────────────────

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
      <button type="button" onClick={onDismiss} aria-label="Dismiss">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────

export function ReservationsPage() {
  const { profile } = useAuth();
  const role = profile?.role ?? 'student';

  const isManagement = isManagementRole(role);
  const isViewer = isViewerRole(role); // hod: read-only full view
  const isStaff = role === 'staff';
  const isMember = role === 'student' || role === 'faculty';
  const isSelfService = isMember || role === 'hod'; // student, faculty, hod

  // Tab only shown to management (admin/librarian) and staff
  const [activeTab, setActiveTab] = useState<'queue' | 'create'>(
    isManagement || isStaff ? 'queue' : 'create'
  );

  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Data
  const [reservations, setReservations] = useState<ReservationWithDetails[]>([]);
  const [books, setBooks] = useState<BookWithDetails[]>([]);
  const [members, setMembers] = useState<ProfileWithMember[]>([]);

  // Create-reservation form state
  const [bookSearch, setBookSearch] = useState('');
  const [selectedBook, setSelectedBook] = useState<BookWithDetails | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMember, setSelectedMember] = useState<ProfileWithMember | null>(null);

  // Queue filters (management)
  const [filterStatus, setFilterStatus] = useState<ReservationStatus | 'all'>('pending');
  const [filterSearch, setFilterSearch] = useState('');

  // ── Data loading ──────────────────────────────────────────

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      if (isSelfService) {
        const [myRes, booksData] = await Promise.all([getMyReservations(), getBooks()]);
        setReservations(myRes);
        setBooks(booksData);
      } else {
        // admin, librarian, staff
        const [allRes, booksData, membersData] = await Promise.all([
          getAllReservations(['pending', 'fulfilled', 'cancelled', 'expired']),
          getBooks(),
          isManagement || isStaff ? getMembers() : Promise.resolve([]),
        ]);
        setReservations(allRes);
        setBooks(booksData);
        setMembers(membersData.filter((m) => m.member !== null));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Derived data ──────────────────────────────────────────

  const filteredBooks = useMemo(() => {
    if (!bookSearch.trim()) return [];
    const q = bookSearch.toLowerCase();
    return books
      .filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          (b.isbn ?? '').toLowerCase().includes(q) ||
          b.authors.some((a) => a.name.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [books, bookSearch]);

  const filteredMembers = useMemo(() => {
    if (!memberSearch.trim()) return [];
    const q = memberSearch.toLowerCase();
    return members
      .filter(
        (m) =>
          m.full_name.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q) ||
          (m.member?.member_code ?? '').toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [members, memberSearch]);

  const queueReservations = useMemo(() => {
    let list = reservations;
    if (filterStatus !== 'all') {
      list = list.filter((r) => r.status === filterStatus);
    }
    if (filterSearch.trim()) {
      const q = filterSearch.toLowerCase();
      list = list.filter(
        (r) =>
          r.book?.title?.toLowerCase().includes(q) ||
          r.member?.profile?.full_name?.toLowerCase().includes(q) ||
          r.member?.member_code?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [reservations, filterStatus, filterSearch]);

  // Stats for staff header
  const pendingCount = reservations.filter((r) => r.status === 'pending').length;
  const totalCount = reservations.length;

  // ── Actions ───────────────────────────────────────────────

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedBook) return;

    setProcessing(true);
    setError('');
    setSuccess('');

    try {
      // For management and staff: selectedMember is optional — they must choose one
      if ((isManagement || isStaff) && !selectedMember?.member) {
        setError('Select a member to reserve for.');
        setProcessing(false);
        return;
      }

      await createReservation(
        selectedBook.id,
        isManagement || isStaff ? selectedMember?.member?.id : undefined
      );

      setSuccess(
        isManagement || isStaff
          ? `Reservation created for ${selectedMember?.full_name} — ${selectedBook.title}.`
          : `You have reserved "${selectedBook.title}". We'll notify you when a copy is available.`
      );
      setSelectedBook(null);
      setSelectedMember(null);
      setBookSearch('');
      setMemberSearch('');
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to create reservation');
    } finally {
      setProcessing(false);
    }
  };

  const handleCancel = async (reservationId: string) => {
    setProcessing(true);
    setError('');
    setSuccess('');
    try {
      await cancelReservation(reservationId);
      setSuccess('Reservation cancelled.');
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to cancel reservation');
    } finally {
      setProcessing(false);
    }
  };

  // ── Loading state ─────────────────────────────────────────

  if (loading && reservations.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Loading reservations..." />
      </div>
    );
  }

  // ── Render ────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-primary-900">Reservations</h2>
          <p className="mt-1 text-sm text-gray-500">
            {isManagement || isStaff || isViewer
              ? `Manage the book reservation queue — ${pendingCount} pending of ${totalCount} total.`
              : 'Reserve books and track your reservation status.'}
          </p>
        </div>
      </div>

      {/* Feedback */}
      {error && <Feedback tone="error" message={error} onDismiss={() => setError('')} />}
      {success && <Feedback tone="success" message={success} onDismiss={() => setSuccess('')} />}

      {/* Tab bar — management, staff, and viewer see Reservation Queue tab; management and staff also see New Reservation */}
      {(isManagement || isStaff || isViewer) && (
        <div className="flex gap-4 border-b border-gray-200">
          <button
            className={`pb-3 text-sm font-medium transition-colors border-b-2 ${
              activeTab === 'queue'
                ? 'border-primary-600 text-primary-700'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
            onClick={() => setActiveTab('queue')}
          >
            Reservation Queue
          </button>
          {(isManagement || isStaff) && (
            <button
              className={`pb-3 text-sm font-medium transition-colors border-b-2 ${
                activeTab === 'create'
                  ? 'border-primary-600 text-primary-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
              onClick={() => setActiveTab('create')}
            >
              New Reservation
            </button>
          )}
        </div>
      )}

      {/* ── Queue view (management queue tab, staff queue tab, or hod) ── */}
      {(((isManagement || isStaff) && activeTab === 'queue') || isViewer) && (
        <QueueView
          reservations={queueReservations}
          filterStatus={filterStatus}
          filterSearch={filterSearch}
          onFilterStatus={setFilterStatus}
          onFilterSearch={setFilterSearch}
          onCancel={isManagement || isStaff ? handleCancel : undefined}
          processing={processing}
        />
      )}

      {/* ── Create tab (management / staff create tab) ── */}
      {(isManagement || isStaff) && activeTab === 'create' && (
        <CreateView
          books={filteredBooks}
          members={filteredMembers}
          selectedBook={selectedBook}
          selectedMember={selectedMember}
          bookSearch={bookSearch}
          memberSearch={memberSearch}
          onBookSearch={setBookSearch}
          onMemberSearch={setMemberSearch}
          onSelectBook={(b) => { setSelectedBook(b); setBookSearch(''); }}
          onSelectMember={(m) => { setSelectedMember(m); setMemberSearch(''); }}
          onClearBook={() => setSelectedBook(null)}
          onClearMember={() => setSelectedMember(null)}
          onSubmit={handleCreate}
          processing={processing}
          isStaff={true}
        />
      )}

      {/* ── Member view (student/faculty/hod) ── */}
      {isSelfService && (
        <div className="space-y-6">
          {/* Create section */}
          <CreateView
            books={filteredBooks}
            members={[]}
            selectedBook={selectedBook}
            selectedMember={null}
            bookSearch={bookSearch}
            memberSearch=""
            onBookSearch={setBookSearch}
            onMemberSearch={() => {}}
            onSelectBook={(b) => { setSelectedBook(b); setBookSearch(''); }}
            onSelectMember={() => {}}
            onClearBook={() => setSelectedBook(null)}
            onClearMember={() => {}}
            onSubmit={handleCreate}
            processing={processing}
            isStaff={false}
          />

          {/* Member's own reservations */}
          <MyReservationsView
            reservations={reservations}
            onCancel={handleCancel}
            processing={processing}
          />
        </div>
      )}
    </div>
  );
}

// ── Queue view (staff / admin / librarian / hod) ──────────────

interface QueueViewProps {
  reservations: ReservationWithDetails[];
  filterStatus: ReservationStatus | 'all';
  filterSearch: string;
  onFilterStatus: (s: ReservationStatus | 'all') => void;
  onFilterSearch: (s: string) => void;
  onCancel?: (id: string) => void;
  processing: boolean;
}

function QueueView({
  reservations,
  filterStatus,
  filterSearch,
  onFilterStatus,
  onFilterSearch,
  onCancel,
  processing,
}: QueueViewProps) {
  const STATUS_OPTIONS: Array<{ value: ReservationStatus | 'all'; label: string }> = [
    { value: 'all', label: 'All' },
    { value: 'pending', label: 'Pending' },
    { value: 'fulfilled', label: 'Fulfilled' },
    { value: 'cancelled', label: 'Cancelled' },
    { value: 'expired', label: 'Expired' },
  ];

  return (
    <Card>
      <CardHeader
        title="Reservation Queue"
        subtitle={`${reservations.length} reservation${reservations.length !== 1 ? 's' : ''}`}
        action={<ListOrdered className="h-5 w-5 text-gray-400" />}
      />
      <CardBody className="space-y-4">
        {/* Filters */}
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
              <Search className="h-4 w-4 text-gray-400" />
            </div>
            <input
              type="text"
              className="input pl-10 w-full"
              placeholder="Search by book title or member name..."
              value={filterSearch}
              onChange={(e) => onFilterSearch(e.target.value)}
            />
          </div>
          <select
            className="input w-full sm:w-40"
            value={filterStatus}
            onChange={(e) => onFilterStatus(e.target.value as ReservationStatus | 'all')}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </CardBody>

      <CardBody className="p-0">
        {reservations.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No reservations match your filters"
            description="Try adjusting the status filter or search term."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-y border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-5 py-3">Queue</th>
                  <th className="px-5 py-3">Book</th>
                  <th className="px-5 py-3">Member</th>
                  <th className="px-5 py-3">Reserved</th>
                  <th className="px-5 py-3">Status</th>
                  {onCancel && <th className="px-5 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {reservations.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="px-5 py-4 text-center">
                      {r.status === 'pending' && r.queue_position > 0 ? (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-700">
                          {r.queue_position}
                        </span>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-primary-900">{r.book?.title}</p>
                      {r.book?.category && (
                        <p className="mt-0.5 text-xs text-gray-500">{r.book.category.name}</p>
                      )}
                      <ReservationPickupDetails r={r} />
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-gray-900">{r.member?.profile?.full_name}</p>
                      <p className="text-xs text-gray-500">{r.member?.member_code}</p>
                    </td>
                    <td className="px-5 py-4 text-gray-600">
                      {new Date(r.reserved_at).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-4">
                      <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                    </td>
                    {onCancel && (
                      <td className="px-5 py-4 text-right">
                        {r.status === 'pending' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={processing}
                            onClick={() => void onCancel(r.id)}
                            className="text-error-600 hover:text-error-700"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Cancel
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

// ── Create reservation view ───────────────────────────────────

interface CreateViewProps {
  books: BookWithDetails[];
  members: ProfileWithMember[];
  selectedBook: BookWithDetails | null;
  selectedMember: ProfileWithMember | null;
  bookSearch: string;
  memberSearch: string;
  onBookSearch: (s: string) => void;
  onMemberSearch: (s: string) => void;
  onSelectBook: (b: BookWithDetails) => void;
  onSelectMember: (m: ProfileWithMember) => void;
  onClearBook: () => void;
  onClearMember: () => void;
  onSubmit: (e: FormEvent) => void;
  processing: boolean;
  isStaff: boolean;
}

function CreateView({
  books,
  members,
  selectedBook,
  selectedMember,
  bookSearch,
  memberSearch,
  onBookSearch,
  onMemberSearch,
  onSelectBook,
  onSelectMember,
  onClearBook,
  onClearMember,
  onSubmit,
  processing,
  isStaff,
}: CreateViewProps) {
  const canSubmit = selectedBook !== null && (!isStaff || selectedMember?.member != null);

  return (
    <Card>
      <CardHeader
        title={isStaff ? 'Create Reservation' : 'Reserve a Book'}
        subtitle={
          isStaff
            ? 'Create a reservation in the queue on behalf of a member.'
            : 'Search for a book and reserve it when no copy is currently available.'
        }
        action={<CalendarClock className="h-5 w-5 text-gray-400" />}
      />
      <CardBody>
        <form onSubmit={onSubmit} className="space-y-5">
          <div className={`grid gap-5 ${isStaff ? 'md:grid-cols-2' : ''}`}>
            {/* Book search */}
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">
                {isStaff ? '1. Select Book' : 'Search Book'}
              </label>
              {!selectedBook ? (
                <>
                  <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                      <Search className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="text"
                      className="input pl-10 w-full"
                      placeholder="Title, ISBN, or author..."
                      value={bookSearch}
                      onChange={(e) => onBookSearch(e.target.value)}
                    />
                  </div>
                  {bookSearch && (
                    <div className="divide-y rounded-md border border-gray-200 shadow-sm overflow-hidden">
                      {books.length > 0 ? (
                        books.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            className="w-full flex items-center justify-between p-3 hover:bg-gray-50 text-left transition-colors"
                            onClick={() => onSelectBook(b)}
                          >
                            <div>
                              <p className="font-medium text-sm text-primary-900">{b.title}</p>
                              <p className="text-xs text-gray-500">
                                {b.authors.map((a) => a.name).join(', ')}
                                {b.isbn ? ` · ${b.isbn}` : ''}
                              </p>
                            </div>
                            <Badge
                              tone={b.copyCounts.available > 0 ? 'success' : 'warning'}
                            >
                              {b.copyCounts.available > 0
                                ? `${b.copyCounts.available} available`
                                : 'Unavailable'}
                            </Badge>
                          </button>
                        ))
                      ) : (
                        <p className="p-3 text-sm text-gray-500 text-center">No books found</p>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-start justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
                  <div>
                    <p className="font-medium text-primary-900">{selectedBook.title}</p>
                    <p className="text-sm text-gray-500 mt-0.5">
                      {selectedBook.authors.map((a) => a.name).join(', ')}
                    </p>
                    <div className="flex flex-wrap gap-2 mt-2">
                      <Badge tone={selectedBook.copyCounts.available > 0 ? 'success' : 'warning'}>
                        {selectedBook.copyCounts.available > 0
                          ? `${selectedBook.copyCounts.available} copy available`
                          : 'All copies unavailable'}
                      </Badge>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClearBook}
                    className="text-gray-400 hover:text-gray-600"
                    aria-label="Change book"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              )}
            </div>

            {/* Member search — staff only */}
            {isStaff && (
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">2. Select Member</label>
                {!selectedMember ? (
                  <>
                    <div className="relative">
                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                        <Search className="h-4 w-4 text-gray-400" />
                      </div>
                      <input
                        type="text"
                        className="input pl-10 w-full"
                        placeholder="Name, email, or member code..."
                        value={memberSearch}
                        onChange={(e) => onMemberSearch(e.target.value)}
                      />
                    </div>
                    {memberSearch && (
                      <div className="divide-y rounded-md border border-gray-200 shadow-sm overflow-hidden">
                        {members.length > 0 ? (
                          members.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              className="w-full flex items-center justify-between p-3 hover:bg-gray-50 text-left transition-colors"
                              onClick={() => onSelectMember(m)}
                            >
                              <div>
                                <p className="font-medium text-sm text-primary-900">{m.full_name}</p>
                                <p className="text-xs text-gray-500">
                                  {m.member?.member_code} · {m.email}
                                </p>
                              </div>
                              <Badge tone={m.member?.is_active ? 'success' : 'error'}>
                                {m.member?.is_active ? 'Active' : 'Inactive'}
                              </Badge>
                            </button>
                          ))
                        ) : (
                          <p className="p-3 text-sm text-gray-500 text-center">No members found</p>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex items-start justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
                    <div>
                      <p className="font-medium text-primary-900">{selectedMember.full_name}</p>
                      <p className="text-sm text-gray-500 mt-0.5">
                        {selectedMember.member?.member_code} · {selectedMember.member?.membership_type}
                      </p>
                      <div className="flex flex-wrap gap-2 mt-2">
                        <Badge tone={selectedMember.member?.is_active ? 'success' : 'error'}>
                          {selectedMember.member?.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onClearMember}
                      className="text-gray-400 hover:text-gray-600"
                      aria-label="Change member"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Submit */}
          <div className="flex justify-end">
            <Button type="submit" disabled={!canSubmit} loading={processing}>
              <CalendarClock className="h-4 w-4" />
              {isStaff ? 'Create Reservation' : 'Reserve Book'}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

// ── Member's own reservations ─────────────────────────────────

interface MyReservationsViewProps {
  reservations: ReservationWithDetails[];
  onCancel: (id: string) => void;
  processing: boolean;
}

function MyReservationsView({ reservations, onCancel, processing }: MyReservationsViewProps) {
  return (
    <Card>
      <CardHeader
        title="My Reservations"
        subtitle={`${reservations.filter((r) => r.status === 'pending').length} active`}
        action={<BookOpen className="h-5 w-5 text-gray-400" />}
      />
      <CardBody className="p-0">
        {reservations.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="No reservations yet"
            description="Search for a book above and reserve it when all copies are unavailable."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-y border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-5 py-3">Book</th>
                  <th className="px-5 py-3">Reserved on</th>
                  <th className="px-5 py-3">Queue</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {reservations.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="px-5 py-4">
                      <p className="font-medium text-primary-900">{r.book?.title}</p>
                      {r.book?.category && (
                        <p className="mt-0.5 text-xs text-gray-500">{r.book.category.name}</p>
                      )}
                      <ReservationPickupDetails r={r} />
                    </td>
                    <td className="px-5 py-4 text-gray-600">
                      {new Date(r.reserved_at).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-4">
                      {r.status === 'pending' && r.queue_position > 0 ? (
                        <span className="text-sm font-medium text-primary-700">
                          #{r.queue_position}
                        </span>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                    </td>
                    <td className="px-5 py-4 text-right">
                      {r.status === 'pending' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={processing}
                          onClick={() => void onCancel(r.id)}
                          className="text-error-600 hover:text-error-700"
                        >
                          Cancel
                        </Button>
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
  );
}
