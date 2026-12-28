// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  profile: null as { role: string } | null,
  getMyLoans: vi.fn(),
  getMyLoanHistory: vi.fn(),
  getLibrarySettings: vi.fn(),
  selfRenewBook: vi.fn(),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ profile: mocks.profile }),
}));

vi.mock('@/services/loans', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/loans')>();
  return {
    ...actual,
    getMyLoans: mocks.getMyLoans,
    getMyLoanHistory: mocks.getMyLoanHistory,
    selfRenewBook: mocks.selfRenewBook,
  };
});

vi.mock('@/services/settings', () => ({
  getLibrarySettings: mocks.getLibrarySettings,
}));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { MyLoansPage } from '@/pages/MyLoansPage';
import type { LibrarySettings } from '@/services/settings';
import type { LoanWithDetails } from '@/types';

const TODAY = '2026-06-15';

function makeSettings(
  overrides: Partial<LibrarySettings> = {},
): LibrarySettings {
  return {
    id: 1,
    loan_duration_days: 14,
    max_renewals: 2,
    student_borrow_limit: 2,
    faculty_borrow_limit: 3,
    fine_per_day: 5,
    max_fine: 200,
    reminder_days_before_due: 2,
    reservation_expiry_days: 3,
    block_borrowing_on_max_fine: false,
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

function makeLoan(overrides: Partial<LoanWithDetails> = {}): LoanWithDetails {
  const base: LoanWithDetails = {
    id: 'loan-1',
    member_id: 'member-1',
    book_copy_id: 'copy-1',
    issued_by: 'librarian-1',
    issued_at: '2026-06-01T00:00:00.000Z',
    due_date: '2026-06-20',
    returned_at: null,
    returned_to: null,
    status: 'active',
    renewal_count: 0,
    created_at: '',
    updated_at: '',
    member: {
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
      profile: {
        id: 'profile-1',
        full_name: 'Test Student',
        email: 'student@example.com',
        phone: null,
        department: null,
        role: 'student',
        register_number: null,
        employee_id: null,
        roll_no: null,
        year: null,
        section: null,
        avatar_url: null,
        is_active: true,
        created_at: '',
        updated_at: '',
      },
    },
    book_copy: {
      id: 'copy-1',
      book_id: 'book-1',
      accession_number: 'ACC-001',
      barcode: null,
      status: 'issued',
      condition: 'good',
      replacement_price: 500,
      location: 'Shelf A',
      acquired_date: null,
      created_at: '',
      updated_at: '',
      book: {
        id: 'book-1',
        book_code: 'CB0001',
        isbn: null,
        title: 'Algorithms',
        book_type: 'Textbook',
        subtitle: null,
        description: null,
        publisher: null,
        publication_year: null,
        edition: null,
        language: 'English',
        pages: null,
        category_id: null,
        shelf_location: null,
        cover_url: null,
        created_at: '',
        updated_at: '',
      },
    },
  };

  return { ...base, ...overrides } as LoanWithDetails;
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  mocks.profile = { role: 'student' };
  mocks.getMyLoans.mockResolvedValue([]);
  mocks.getMyLoanHistory.mockResolvedValue([]);
  mocks.getLibrarySettings.mockResolvedValue(makeSettings());
  mocks.selfRenewBook.mockResolvedValue({
    renewal_count: 1,
    max_renewals: 2,
    new_due_date: '2026-07-04',
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});


describe('MyLoansPage', () => {
  it('shows a loading spinner while data loads', async () => {
    const pending = deferred<LoanWithDetails[]>();
    mocks.getMyLoans.mockReturnValue(pending.promise);

    render(<MyLoansPage />);
    expect(screen.getByText('Loading your loans...')).toBeInTheDocument();

    pending.resolve([]);
    await waitFor(() =>
      expect(screen.queryByText('Loading your loans...')).not.toBeInTheDocument(),
    );
  });

  it('shows an alert when loading fails', async () => {
    mocks.getMyLoans.mockRejectedValue(new Error('Network down'));
    render(<MyLoansPage />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Network down');
  });

  it('shows empty states when there are no loans or history', async () => {
    render(<MyLoansPage />);

    expect(await screen.findByText('No books issued')).toBeInTheDocument();
    expect(screen.getByText('No loan history yet')).toBeInTheDocument();
  });

  it('renders active loans with derived status text', async () => {
    mocks.getMyLoans.mockResolvedValue([
      makeLoan({ id: 'loan-active', due_date: '2026-06-20' }),
      makeLoan({ id: 'loan-today', due_date: TODAY }),
      makeLoan({ id: 'loan-overdue', due_date: '2026-06-12' }),
    ]);
    const returned = makeLoan({
      id: 'loan-returned',
      status: 'returned',
      returned_at: '2026-06-10T00:00:00.000Z',
    });
    const lost = makeLoan({
      id: 'loan-lost',
      status: 'lost',
      returned_at: null,
      book_copy: {
        ...makeLoan().book_copy,
        book: { ...makeLoan().book_copy.book, title: 'Lost Tales' },
      },
    });
    mocks.getMyLoanHistory.mockResolvedValue([returned, lost]);

    render(<MyLoansPage />);

    expect((await screen.findAllByText('Algorithms')).length).toBeGreaterThan(0);
    expect(screen.getByText('5 days remaining')).toBeInTheDocument();
    expect(screen.getByText('Due today')).toBeInTheDocument();
    expect(screen.getByText('3 days overdue')).toBeInTheDocument();
    expect(screen.getAllByText('Active')).toHaveLength(2);
    expect(screen.getByText('Overdue')).toBeInTheDocument();

    expect(screen.getByText('Lost Tales')).toBeInTheDocument();
    expect(screen.getByText('Returned', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Lost', { selector: 'span' })).toBeInTheDocument();
  });

  it('shows the Renew action only for self-renew roles', async () => {
    mocks.getMyLoans.mockResolvedValue([makeLoan()]);
    render(<MyLoansPage />);

    expect(
      await screen.findByRole('button', { name: /Renew/ }),
    ).toBeInTheDocument();
  });

  it('hides the Renew action for non-self-renew roles', async () => {
    mocks.profile = { role: 'librarian' };
    mocks.getMyLoans.mockResolvedValue([makeLoan()]);
    render(<MyLoansPage />);

    expect(await screen.findByText('Algorithms')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Renew/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Action')).not.toBeInTheDocument();
  });
});


describe('MyLoansPage renewal', () => {
  it('disables Renew and shows Limit reached at the renewal limit', async () => {
    mocks.getMyLoans.mockResolvedValue([makeLoan({ renewal_count: 2 })]);
    render(<MyLoansPage />);

    const renew = await screen.findByRole('button', { name: /Renew/ });
    expect(renew).toBeDisabled();
    expect(screen.getByText('Limit reached')).toBeInTheDocument();
  });

  it('renews after confirmation and shows the new due date', async () => {
    mocks.getMyLoans.mockResolvedValue([makeLoan()]);
    render(<MyLoansPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Renew/ }));

    await waitFor(() =>
      expect(mocks.selfRenewBook).toHaveBeenCalledWith('loan-1'),
    );
    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining('Renew "Algorithms"?'),
    );
    expect(
      await screen.findByText(/renewed\. New due date:/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not renew when confirmation is declined', async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    mocks.getMyLoans.mockResolvedValue([makeLoan()]);
    render(<MyLoansPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Renew/ }));

    await waitFor(() => expect(window.confirm).toHaveBeenCalled());
    expect(mocks.selfRenewBook).not.toHaveBeenCalled();
  });

  it('shows an alert when renewal fails', async () => {
    mocks.selfRenewBook.mockRejectedValue(new Error('Renewal denied'));
    mocks.getMyLoans.mockResolvedValue([makeLoan()]);
    render(<MyLoansPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Renew/ }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Renewal denied');
  });
});

