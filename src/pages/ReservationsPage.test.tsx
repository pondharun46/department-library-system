// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';

const mocks = vi.hoisted(() => ({
  profile: { id: 'librarian-1', role: 'librarian' } as {
    id: string;
    role: string;
  } | null,
  getAllReservations: vi.fn(),
  getMyReservations: vi.fn(),
  createReservation: vi.fn(),
  cancelReservation: vi.fn(),
  getBooks: vi.fn(),
  getMembers: vi.fn(),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ profile: mocks.profile }),
}));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

vi.mock('@/services/reservations', () => ({
  getAllReservations: mocks.getAllReservations,
  getMyReservations: mocks.getMyReservations,
  createReservation: mocks.createReservation,
  cancelReservation: mocks.cancelReservation,
}));

vi.mock('@/services/books', () => ({ getBooks: mocks.getBooks }));

vi.mock('@/services/members', () => ({ getMembers: mocks.getMembers }));

import { ReservationsPage } from '@/pages/ReservationsPage';
import type {
  BookCopy,
  BookWithDetails,
  Member,
  Profile,
  ProfileWithMember,
  ReservationWithDetails,
} from '@/types';

const TODAY = '2026-06-15';

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'profile-1',
    full_name: 'Asha Verma',
    email: 'asha@example.com',
    phone: null,
    department: 'Computer Science',
    role: 'student',
    register_number: 'REG-001',
    employee_id: null,
    roll_no: null,
    year: 2,
    section: 'A',
    avatar_url: null,
    is_active: true,
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

function makeMember(
  overrides: Partial<Member> = {},
  profileOverrides: Partial<Profile> = {},
): Member & { profile: Profile } {
  return {
    id: 'member-1',
    profile_id: 'profile-1',
    member_code: 'MEM-001',
    membership_type: 'student',
    max_books: 2,
    membership_date: '2026-01-01',
    expiry_date: null,
    is_active: true,
    created_at: '',
    updated_at: '',
    profile: makeProfile(profileOverrides),
    ...overrides,
  };
}

function makeProfileWithMember(
  memberOverrides: Partial<Member> = {},
  profileOverrides: Partial<Profile> = {},
): ProfileWithMember {
  const member = makeMember(memberOverrides, profileOverrides);
  return { ...member.profile, member };
}

function makeCopy(overrides: Partial<BookCopy> = {}): BookCopy {
  return {
    id: 'copy-1',
    book_id: 'book-1',
    accession_number: 'ACC-001',
    barcode: 'BAR-001',
    status: 'issued',
    condition: 'good',
    replacement_price: 500,
    location: 'Shelf A',
    acquired_date: '2026-01-01',
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

function makeBook(overrides: Partial<BookWithDetails> = {}): BookWithDetails {
  return {
    id: 'book-1',
    book_code: 'CB0001',
    isbn: '9780262033848',
    title: 'Algorithms',
    book_type: 'Textbook',
    subtitle: null,
    description: null,
    publisher: 'MIT Press',
    publication_year: 2022,
    edition: '4',
    language: 'English',
    pages: 1312,
    category_id: null,
    shelf_location: 'QA76',
    cover_url: null,
    created_at: '',
    updated_at: '',
    category: null,
    authors: [
      {
        id: 'author-1',
        name: 'Thomas Cormen',
        bio: null,
        created_at: '',
        updated_at: '',
      },
    ],
    copies: [makeCopy()],
    copyCounts: { total: 1, available: 0, issued: 1, reserved: 0, unavailable: 0 },
    ...overrides,
  };
}

function makeReservation(
  overrides: Partial<ReservationWithDetails> = {},
): ReservationWithDetails {
  return {
    id: 'reservation-1',
    member_id: 'member-1',
    book_id: 'book-1',
    reserved_at: '2026-06-10T00:00:00.000Z',
    expires_at: '2026-06-20T00:00:00.000Z',
    status: 'pending',
    notified_at: '2026-06-14T00:00:00.000Z',
    fulfilled_at: null,
    fulfilled_loan_id: null,
    held_copy_id: 'copy-1',
    created_at: '',
    updated_at: '',
    member: makeMember(),
    book: makeBook(),
    queue_position: 1,
    ...overrides,
  };
}

function makeSecondReservation(): ReservationWithDetails {
  return makeReservation({
    id: 'reservation-2',
    member_id: 'member-2',
    book_id: 'book-2',
    status: 'fulfilled',
    notified_at: null,
    fulfilled_at: '2026-06-12T00:00:00.000Z',
    queue_position: 0,
    member: makeMember(
      { id: 'member-2', profile_id: 'profile-2', member_code: 'MEM-002' },
      {
        id: 'profile-2',
        full_name: 'Reserved Reader',
        email: 'reserved@example.com',
      },
    ),
    book: makeBook({
      id: 'book-2',
      book_code: 'CB0002',
      title: 'Database Systems',
      isbn: '9780134757247',
    }),
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mockStaffData({
  reservations = [] as ReservationWithDetails[],
  books = [makeBook()] as BookWithDetails[],
  members = [makeProfileWithMember()] as ProfileWithMember[],
}: {
  reservations?: ReservationWithDetails[];
  books?: BookWithDetails[];
  members?: ProfileWithMember[];
} = {}) {
  mocks.getAllReservations.mockResolvedValue(reservations);
  mocks.getBooks.mockResolvedValue(books);
  mocks.getMembers.mockResolvedValue(members);
}

function mockMemberData({
  reservations = [] as ReservationWithDetails[],
  books = [makeBook()] as BookWithDetails[],
}: {
  reservations?: ReservationWithDetails[];
  books?: BookWithDetails[];
} = {}) {
  mocks.getMyReservations.mockResolvedValue(reservations);
  mocks.getBooks.mockResolvedValue(books);
}

function renderWithToast(ui: JSX.Element) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}

async function renderStaffReady(
  options: Parameters<typeof mockStaffData>[0] = {},
) {
  mockStaffData(options);
  renderWithToast(<ReservationsPage />);
  await screen.findByRole('tab', { name: 'Reservation Queue' });
}

async function renderMemberReady(
  options: Parameters<typeof mockMemberData>[0] = {},
) {
  mockMemberData(options);
  renderWithToast(<ReservationsPage />);
  await screen.findByPlaceholderText('Title, ISBN, or author...');
}

function bookSearchInput() {
  return screen.getByPlaceholderText('Title, ISBN, or author...');
}

function memberSearchInput() {
  return screen.getByPlaceholderText('Name, email, or member code...');
}

function queueSearchInput() {
  return screen.getByPlaceholderText(
    'Search by book title or member name...',
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  mocks.profile = { id: 'librarian-1', role: 'librarian' };
  mocks.createReservation.mockResolvedValue({ id: 'reservation-new' });
  mocks.cancelReservation.mockResolvedValue(undefined);
  mockStaffData();
  mockMemberData();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ReservationsPage staff queue', () => {
  it('shows a loading spinner while reservations load', async () => {
    const pending = deferred<ReservationWithDetails[]>();
    mocks.getAllReservations.mockReturnValue(pending.promise);

    renderWithToast(<ReservationsPage />);
    expect(screen.getByText('Loading reservations...')).toBeInTheDocument();

    pending.resolve([]);
    await waitFor(() =>
      expect(
        screen.queryByText('Loading reservations...'),
      ).not.toBeInTheDocument(),
    );
  });

  it('shows an error when loading fails', async () => {
    mocks.getAllReservations.mockRejectedValue(
      new Error('Queue unavailable'),
    );
    mocks.getBooks.mockResolvedValue([]);
    mocks.getMembers.mockResolvedValue([]);

    renderWithToast(<ReservationsPage />);

    expect(
      await screen.findByText('Queue unavailable'),
    ).toBeInTheDocument();
  });

  it('renders pending reservations with queue, pickup, and counts', async () => {
    await renderStaffReady({
      reservations: [makeReservation(), makeSecondReservation()],
    });

    expect(
      screen.getByText(/1 pending of 2 total/),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Asha Verma')).toHaveLength(1);
    expect(
      screen.getAllByText('Pending', { selector: 'span' }),
    ).toHaveLength(1);
    expect(screen.getByText(/Ready for pickup/)).toBeInTheDocument();
    expect(
      screen.queryByText('Fulfilled', { selector: 'span' }),
    ).not.toBeInTheDocument();
  });

  it('shows expiry for unnotified pending and fulfilled date for fulfilled', async () => {
    const unnotified = makeReservation({
      id: 'reservation-unnotified',
      notified_at: null,
      book: makeBook({ id: 'book-3', title: 'Unnotified Tales' }),
    });
    const fulfilled = makeSecondReservation();
    await renderStaffReady({ reservations: [unnotified, fulfilled] });

    fireEvent.change(
      screen.getByDisplayValue('Pending'),
      { target: { value: 'all' } },
    );

    expect(await screen.findByText(/Expires/)).toBeInTheDocument();
    expect(screen.getAllByText('Database Systems')).toHaveLength(1);
    expect(screen.getByText('Fulfilled', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(/Fulfilled \d/)).toBeInTheDocument();
  });

  it('filters the queue by status and search text', async () => {
    await renderStaffReady({
      reservations: [makeReservation(), makeSecondReservation()],
    });

    fireEvent.change(
      screen.getByDisplayValue('Pending'),
      { target: { value: 'fulfilled' } },
    );
    expect(screen.queryByText('Algorithms')).not.toBeInTheDocument();
    expect(screen.getByText('Database Systems')).toBeInTheDocument();

    fireEvent.change(
      screen.getByDisplayValue('Fulfilled'),
      { target: { value: 'all' } },
    );
    fireEvent.change(queueSearchInput(), {
      target: { value: 'Reserved Reader' },
    });

    expect(screen.getByText('Database Systems')).toBeInTheDocument();
    expect(screen.queryByText('Algorithms')).not.toBeInTheDocument();
  });

  it('cancels a pending reservation from the queue and reloads', async () => {
    await renderStaffReady({ reservations: [makeReservation()] });

    fireEvent.click(screen.getByRole('button', { name: /Cancel/ }));

    await waitFor(() =>
      expect(mocks.cancelReservation).toHaveBeenCalledWith('reservation-1'),
    );
    expect(
      await screen.findByText('Reservation cancelled.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.getAllReservations).toHaveBeenCalledTimes(2),
    );
  });

  it('shows an error when cancelling fails', async () => {
    mocks.cancelReservation.mockRejectedValue(
      new Error('Reservation already fulfilled'),
    );
    await renderStaffReady({ reservations: [makeReservation()] });

    fireEvent.click(screen.getByRole('button', { name: /Cancel/ }));

    expect(
      await screen.findByText('Reservation already fulfilled'),
    ).toBeInTheDocument();
  });

  it('shows self-service view for hod (own reservations only, no queue)', async () => {
    mocks.profile = { id: 'hod-1', role: 'hod' };
    await renderMemberReady({ reservations: [makeReservation()] });

    // No reservation queue tab
    expect(
      screen.queryByRole('tab', { name: 'Reservation Queue' }),
    ).not.toBeInTheDocument();

    // Self-service create
    expect(screen.getByRole('button', { name: 'Reserve Book' })).toBeInTheDocument();

    // My Reservations view
    expect(screen.getByText('Algorithms')).toBeInTheDocument();
    expect(screen.getByText(/Ready for pickup/)).toBeInTheDocument();
    expect(screen.getByText('#1')).toBeInTheDocument();

    // Can cancel own reservation
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() =>
      expect(mocks.cancelReservation).toHaveBeenCalledWith('reservation-1'),
    );
    expect(
      await screen.findByText('Reservation cancelled.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.getMyReservations).toHaveBeenCalledTimes(2),
    );
  });
});

describe('ReservationsPage staff create', () => {
  async function openCreateTab() {
    await renderStaffReady();
    fireEvent.click(screen.getByRole('tab', { name: 'New Reservation' }));
  }

  it('keeps submit disabled until a book is selected', async () => {
    await openCreateTab();

    expect(
      screen.getByRole('button', { name: 'Create Reservation' }),
    ).toBeDisabled();

    fireEvent.change(bookSearchInput(), { target: { value: 'Algo' } });
    fireEvent.click(
      await screen.findByRole('button', { name: /Algorithms/ }),
    );

    expect(screen.getByText('Thomas Cormen')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Create Reservation' }),
    ).toBeDisabled();
  });

  it('creates a reservation for the selected member', async () => {
    await openCreateTab();

    fireEvent.change(bookSearchInput(), { target: { value: 'Algo' } });
    fireEvent.click(
      await screen.findByRole('button', { name: /Algorithms/ }),
    );

    fireEvent.change(memberSearchInput(), { target: { value: 'Asha' } });
    fireEvent.click(
      await screen.findByRole('button', { name: /Asha Verma/ }),
    );

    const submit = screen.getByRole('button', {
      name: 'Create Reservation',
    });
    expect(submit).toBeEnabled();

    fireEvent.click(submit);

    await waitFor(() =>
      expect(mocks.createReservation).toHaveBeenCalledWith(
        'book-1',
        'member-1',
      ),
    );
    expect(
      await screen.findByText(
        'Reservation created for Asha Verma — Algorithms.',
      ),
    ).toBeInTheDocument();
  });

  it('shows an error when creating a reservation fails', async () => {
    mocks.createReservation.mockRejectedValue(
      new Error('You already have an active reservation for this book.'),
    );
    await openCreateTab();

    fireEvent.change(bookSearchInput(), { target: { value: 'Algo' } });
    fireEvent.click(
      await screen.findByRole('button', { name: /Algorithms/ }),
    );
    fireEvent.change(memberSearchInput(), { target: { value: 'Asha' } });
    fireEvent.click(
      await screen.findByRole('button', { name: /Asha Verma/ }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Create Reservation' }),
    );

    expect(
      await screen.findByText(
        'You already have an active reservation for this book.',
      ),
    ).toBeInTheDocument();
    expect(mocks.createReservation).toHaveBeenCalledWith(
      'book-1',
      'member-1',
    );
  });
});


describe('ReservationsPage member view', () => {
  it('reserves a book for the signed-in member', async () => {
    mocks.profile = { id: 'student-1', role: 'student' };
    await renderMemberReady();

    expect(
      screen.queryByRole('tab', { name: 'Reservation Queue' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reserve Book' }),
    ).toBeDisabled();

    fireEvent.change(bookSearchInput(), { target: { value: 'Algo' } });
    fireEvent.click(
      await screen.findByRole('button', { name: /Algorithms/ }),
    );

    const submit = screen.getByRole('button', { name: 'Reserve Book' });
    expect(submit).toBeEnabled();

    fireEvent.click(submit);

    await waitFor(() =>
      expect(mocks.createReservation).toHaveBeenCalledWith(
        'book-1',
        undefined,
      ),
    );
    expect(
      await screen.findByText(
        'You have reserved "Algorithms". We\'ll notify you when a copy is available.',
      ),
    ).toBeInTheDocument();
  });

  it('shows empty, pickup, and cancel states for own reservations', async () => {
    mocks.profile = { id: 'student-1', role: 'student' };
    await renderMemberReady({ reservations: [] });

    expect(screen.getByText('No reservations yet')).toBeInTheDocument();
  });

  it('cancels an own pending reservation', async () => {
    mocks.profile = { id: 'student-1', role: 'student' };
    await renderMemberReady({ reservations: [makeReservation()] });

    expect(screen.getByText('Algorithms')).toBeInTheDocument();
    expect(screen.getByText(/Ready for pickup/)).toBeInTheDocument();
    expect(screen.getByText('#1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() =>
      expect(mocks.cancelReservation).toHaveBeenCalledWith('reservation-1'),
    );
    expect(
      await screen.findByText('Reservation cancelled.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.getMyReservations).toHaveBeenCalledTimes(2),
    );
  });
});

describe('ReservationsPage staff role', () => {
  it('allows staff to view the reservation queue, see New Reservation tab, create reservation, and cancel reservation', async () => {
    mocks.profile = { id: 'staff-1', role: 'staff' };
    await renderStaffReady({ reservations: [makeReservation()] });

    // View full reservation queue
    expect(screen.getByText('Algorithms')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Reservation Queue' })).toBeInTheDocument();

    // See New Reservation tab and click it
    const newReservationTab = screen.getByRole('tab', { name: 'New Reservation' });
    expect(newReservationTab).toBeInTheDocument();
    fireEvent.click(newReservationTab);

    // Create reservation for a member
    fireEvent.change(bookSearchInput(), { target: { value: 'Algo' } });
    fireEvent.click(await screen.findByRole('button', { name: /Algorithms/ }));

    fireEvent.change(memberSearchInput(), { target: { value: 'Asha' } });
    fireEvent.click(await screen.findByRole('button', { name: /Asha Verma/ }));

    const submit = screen.getByRole('button', { name: 'Create Reservation' });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    await waitFor(() =>
      expect(mocks.createReservation).toHaveBeenCalledWith('book-1', 'member-1'),
    );
    expect(
      await screen.findByText('Reservation created for Asha Verma — Algorithms.'),
    ).toBeInTheDocument();

    // Go back to Queue tab and cancel reservation
    fireEvent.click(screen.getByRole('tab', { name: 'Reservation Queue' }));
    fireEvent.click(screen.getByRole('button', { name: /Cancel/ }));

    await waitFor(() =>
      expect(mocks.cancelReservation).toHaveBeenCalledWith('reservation-1'),
    );
    expect(
      await screen.findByText('Reservation cancelled.'),
    ).toBeInTheDocument();
  });
});
