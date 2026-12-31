// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';

function renderWithToast(ui: JSX.Element) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}

const mocks = vi.hoisted(() => ({
  profile: {
    id: 'librarian-1',
    role: 'librarian',
  } as { id: string; role: string } | null,
  getMembers: vi.fn(),
  getBooks: vi.fn(),
  getActiveLoans: vi.fn(),
  getLoanHistory: vi.fn(),
  getAllReservations: vi.fn(),
  getLibrarySettings: vi.fn(),
  issueBook: vi.fn(),
  renewBook: vi.fn(),
  returnBookWithCondition: vi.fn(),
  createBookCopy: vi.fn(),
  createAuditLog: vi.fn(),
  downloadCsv: vi.fn(),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ profile: mocks.profile }),
}));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

vi.mock('@/services/loans', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/loans')>();
  return {
    ...actual,
    getActiveLoans: mocks.getActiveLoans,
    getLoanHistory: mocks.getLoanHistory,
    issueBook: mocks.issueBook,
    renewBook: mocks.renewBook,
    returnBookWithCondition: mocks.returnBookWithCondition,
  };
});

vi.mock('@/services/members', () => ({ getMembers: mocks.getMembers }));
vi.mock('@/services/books', () => ({
  getBooks: mocks.getBooks,
  createBookCopy: mocks.createBookCopy,
}));
vi.mock('@/services/reservations', () => ({
  getAllReservations: mocks.getAllReservations,
}));
vi.mock('@/services/settings', () => ({
  getLibrarySettings: mocks.getLibrarySettings,
}));
vi.mock('@/services/auditLogs', () => ({
  createAuditLog: mocks.createAuditLog,
}));
vi.mock('@/lib/csv', () => ({ downloadCsv: mocks.downloadCsv }));

import { IssueReturnPage } from '@/pages/IssueReturnPage';
import type { LibrarySettings } from '@/services/settings';
import type {
  BookCopy,
  BookWithDetails,
  LoanWithDetails,
  Member,
  Profile,
  ProfileWithMember,
  ReservationWithDetails,
} from '@/types';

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
    status: 'available',
    condition: 'good',
    replacement_price: 500,
    location: 'Shelf A',
    acquired_date: '2026-01-01',
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

function makeBook(
  overrides: Partial<BookWithDetails> = {},
): BookWithDetails {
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
    authors: [],
    copies: [makeCopy()],
    copyCounts: {
      total: 1,
      available: 1,
      issued: 0,
      reserved: 0,
      unavailable: 0,
    },
    ...overrides,
  };
}

function makeLoan(overrides: Partial<LoanWithDetails> = {}): LoanWithDetails {
  return {
    id: 'loan-1',
    member_id: 'member-1',
    book_copy_id: 'copy-1',
    issued_by: 'librarian-1',
    issued_at: '2026-06-01T00:00:00.000Z',
    due_date: '2026-06-20T00:00:00.000Z',
    returned_at: null,
    returned_to: null,
    status: 'active',
    renewal_count: 0,
    created_at: '',
    updated_at: '',
    member: makeMember(),
    book_copy: { ...makeCopy({ status: 'issued' }), book: makeBook() },
    ...overrides,
  };
}

function makeReservation(
  overrides: Partial<ReservationWithDetails> = {},
): ReservationWithDetails {
  return {
    id: 'reservation-1',
    member_id: 'member-2',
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
    member: makeMember(
      { id: 'member-2', profile_id: 'profile-2', member_code: 'MEM-002' },
      {
        id: 'profile-2',
        full_name: 'Reserved Reader',
        email: 'reserved@example.com',
      },
    ),
    book: makeBook(),
    queue_position: 1,
    ...overrides,
  };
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


function mockLoadData({
  members = [makeProfileWithMember()],
  books = [makeBook()],
  activeLoans = [],
  loanHistory = [],
  reservations = [],
  settings = makeSettings(),
}: {
  members?: ProfileWithMember[];
  books?: BookWithDetails[];
  activeLoans?: LoanWithDetails[];
  loanHistory?: LoanWithDetails[];
  reservations?: ReservationWithDetails[];
  settings?: LibrarySettings;
} = {}) {
  mocks.getMembers.mockResolvedValue(members);
  mocks.getBooks.mockResolvedValue(books);
  mocks.getActiveLoans.mockResolvedValue(activeLoans);
  mocks.getLoanHistory.mockResolvedValue(loanHistory);
  mocks.getAllReservations.mockResolvedValue(reservations);
  mocks.getLibrarySettings.mockResolvedValue(settings);
}

async function renderReady(
  options: Parameters<typeof mockLoadData>[0] = {},
) {
  mockLoadData(options);
  renderWithToast(<IssueReturnPage />);
  await screen.findByRole('button', { name: 'Return Book / Active Loans' });
}

function memberSearchInput() {
  return screen.getByPlaceholderText('Name, email, member code...');
}

function copySearchInput() {
  return screen.getByPlaceholderText('Scan ISBN / Book ID or search...');
}

// The Issue tab button and the form submit share the name "Issue Book";
// only the submit is a submit button, so scope queries to it.
function issueSubmitButton() {
  return document.querySelector<HTMLButtonElement>(
    'button[type="submit"]',
  )!;
}

// Several IssueReturnPage labels are not programmatically associated with
// their controls (no htmlFor / wrapping), so getByLabelText cannot resolve
// them. These helpers select the single in-page/dialog control structurally.
function issueDueDateInput() {
  return document.querySelector<HTMLInputElement>('input[type="date"]')!;
}

function dialogDateInput(dialog: HTMLElement) {
  return dialog.querySelector<HTMLInputElement>('input[type="date"]')!;
}

function returnConditionSelect(dialog: HTMLElement) {
  return dialog.querySelector<HTMLSelectElement>('select')!;
}

function replacementCheckbox(dialog: HTMLElement) {
  return dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
}

function replacementAccessionInput(dialog: HTMLElement) {
  return within(dialog).getByPlaceholderText('e.g. ACC-1024');
}

async function selectEligibleMember() {
  fireEvent.change(memberSearchInput(), { target: { value: 'Asha' } });
  fireEvent.click(
    await screen.findByRole('button', { name: /Asha Verma/ }),
  );
}

async function selectAvailableCopy(title = 'Algorithms') {
  fireEvent.change(copySearchInput(), { target: { value: title } });
  fireEvent.click(
    await screen.findByRole('button', {
      name: new RegExp(`${title}.*Acc No:`),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  mocks.profile = { id: 'librarian-1', role: 'librarian' };
  mocks.issueBook.mockResolvedValue({ id: 'loan-new' });
  mocks.renewBook.mockResolvedValue({ renewal_count: 1, max_renewals: 2 });
  mocks.returnBookWithCondition.mockResolvedValue({ fine_amount: 0 });
  mocks.createBookCopy.mockResolvedValue({
    id: 'copy-replacement',
    accession_number: 'ACC-NEW',
    barcode: null,
    replacement_price: 500,
    location: 'Shelf A',
  });
  mocks.createAuditLog.mockResolvedValue(undefined);
  mocks.downloadCsv.mockReturnValue('active-loans-2026-06-15.csv');
  mockLoadData();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});


describe('IssueReturnPage loading and issue flow', () => {
  it('shows loading while circulation data loads', async () => {
    const pending = deferred<ProfileWithMember[]>();
    mocks.getMembers.mockReturnValue(pending.promise);
    renderWithToast(<IssueReturnPage />);

    expect(screen.getByText('Loading circulation data...')).toBeInTheDocument();
    pending.resolve([]);
    await waitFor(() =>
      expect(
        screen.queryByText('Loading circulation data...'),
      ).not.toBeInTheDocument(),
    );
  });

  it('shows status feedback when initial loading fails', async () => {
    mocks.getMembers.mockRejectedValue(new Error('Circulation unavailable'));
    renderWithToast(<IssueReturnPage />);

    expect(
      await screen.findByText('Circulation unavailable'),
    ).toBeInTheDocument();
  });

  it('keeps issue controls disabled before an eligible member and copy are selected', async () => {
    await renderReady();

    expect(memberSearchInput()).toBeEnabled();
    expect(copySearchInput()).toBeDisabled();
    expect(issueDueDateInput()).toBeDisabled();
    expect(
      issueSubmitButton(),
    ).toBeDisabled();
  });

  it('shows ineligibility and disables copy controls at the student borrow limit', async () => {
    await renderReady({
      activeLoans: [
        makeLoan({ id: 'loan-a', member_id: 'member-1' }),
        makeLoan({ id: 'loan-b', member_id: 'member-1' }),
      ],
    });

    await selectEligibleMember();

    expect(
      screen.getByText('This member is not eligible to borrow more books.'),
    ).toBeInTheDocument();
    expect(copySearchInput()).toBeDisabled();
    expect(issueDueDateInput()).toBeDisabled();
    expect(
      issueSubmitButton(),
    ).toBeDisabled();
  });

  it('issues an available copy, reports success, resets selection, and reloads data', async () => {
    await renderReady();
    mocks.getMembers.mockClear();

    await selectEligibleMember();
    await selectAvailableCopy();
    fireEvent.change(issueDueDateInput(), {
      target: { value: '2026-06-29' },
    });
    fireEvent.click(issueSubmitButton());

    await waitFor(() =>
      expect(mocks.issueBook).toHaveBeenCalledWith(
        'member-1',
        'copy-1',
        '2026-06-29',
      ),
    );
    expect(
      await screen.findByText(
        'Successfully issued "Algorithms" to Asha Verma.',
      ),
    ).toBeInTheDocument();
    expect(memberSearchInput()).toHaveValue('');
    expect(issueDueDateInput()).toBeDisabled();
    await waitFor(() => expect(mocks.getMembers).toHaveBeenCalled());
  });

  it('shows issue failures and keeps the selected member', async () => {
    mocks.issueBook.mockRejectedValue(new Error('Copy already issued'));
    await renderReady();

    await selectEligibleMember();
    await selectAvailableCopy();
    fireEvent.change(issueDueDateInput(), {
      target: { value: '2026-06-29' },
    });
    fireEvent.click(issueSubmitButton());

    expect(
      await screen.findByText('Copy already issued'),
    ).toBeInTheDocument();
    expect(screen.getByText('Asha Verma')).toBeInTheDocument();
  });

  it('warns when a held copy belongs to another member', async () => {
    const heldBook = makeBook({
      copies: [makeCopy({ id: 'copy-held', status: 'reserved' })],
    });
    await renderReady({
      books: [heldBook],
      reservations: [makeReservation({ held_copy_id: 'copy-held' })],
    });

    await selectEligibleMember();
    await selectAvailableCopy();

    expect(
      screen.getByText(/This copy is held for Reserved Reader/),
    ).toBeInTheDocument();
    expect(screen.getByText(/please notify the reserver/)).toBeInTheDocument();
  });

  it('notes fulfilment when the held copy belongs to the selected member', async () => {
    const heldBook = makeBook({
      copies: [makeCopy({ id: 'copy-held', status: 'reserved' })],
    });
    await renderReady({
      books: [heldBook],
      reservations: [
        makeReservation({
          held_copy_id: 'copy-held',
          member_id: 'member-1',
        }),
      ],
    });

    await selectEligibleMember();
    await selectAvailableCopy();

    expect(
      screen.getByText(/held for the selected member/),
    ).toBeInTheDocument();
  });
});


describe('IssueReturnPage active loans, renewal, and export', () => {
  it('filters active loans by search and derived overdue status and paginates', async () => {
    const manyLoans = Array.from({ length: 12 }, (_, index) =>
      makeLoan({
        id: `loan-${index + 1}`,
        due_date:
          index === 0
            ? '2026-06-12T00:00:00.000Z'
            : '2026-06-20T00:00:00.000Z',
        book_copy: {
          ...makeCopy({
            id: `copy-${index + 1}`,
            accession_number: `ACC-${index + 1}`,
            status: 'issued',
          }),
          book: makeBook({
            id: `book-${index + 1}`,
            title: `Book ${index + 1}`,
            copies: [],
          }),
        },
      }),
    );
    await renderReady({ activeLoans: manyLoans });

    fireEvent.click(
      screen.getByRole('button', { name: 'Return Book / Active Loans' }),
    );

    expect(await screen.findByText('Book 1')).toBeInTheDocument();
    expect(screen.getByText('Overdue by 3 days')).toBeInTheDocument();
    // Default page size is 25, so all 12 loans fit on one page.
    expect(screen.getByText('Showing 1–12 of 12 results')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Rows per page'), {
      target: { value: '10' },
    });
    expect(screen.getByText('Showing 1–10 of 12 results')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Showing 11–12 of 12 results')).toBeInTheDocument();
    expect(screen.queryByText('Book 1')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));

    fireEvent.change(screen.getByLabelText('Filter active loans by status'), {
      target: { value: 'overdue' },
    });
    expect(screen.getByText('Book 1')).toBeInTheDocument();
    expect(screen.queryByText('Book 2')).not.toBeInTheDocument();
    expect(screen.getByText('Showing 1–1 of 1 results')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search active loans'), {
      target: { value: 'no such loan' },
    });
    expect(await screen.findByText('No matching loans')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Export CSV/ }),
    ).toBeDisabled();
  });

  it('exports filtered active loans and writes the export audit', async () => {
    await renderReady({ activeLoans: [makeLoan()] });
    fireEvent.click(
      screen.getByRole('button', { name: 'Return Book / Active Loans' }),
    );
    await screen.findByText('Algorithms');

    fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }));

    expect(mocks.downloadCsv).toHaveBeenCalledWith(
      'active-loans',
      expect.arrayContaining(['Book Title', 'Days Overdue']),
      [
        expect.arrayContaining([
          'Algorithms',
          'CB0001',
          'ACC-001',
          'Active',
          0,
          0,
        ]),
      ],
    );
    expect(
      await screen.findByText(
        'Exported 1 active loan to CSV (active-loans-2026-06-15.csv).',
      ),
    ).toBeInTheDocument();
    expect(mocks.createAuditLog).toHaveBeenCalledWith({
      action: 'export_csv',
      entity_type: 'loan',
      entity_id: null,
      details: {
        filename: 'active-loans-2026-06-15.csv',
        row_count: 1,
        filters: { search: '', status: 'all' },
      },
    });
  });

  it('disables renewal for a loan at the maximum and explains the reason', async () => {
    await renderReady({
      activeLoans: [makeLoan({ renewal_count: 2 })],
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Return Book / Active Loans' }),
    );

    const renew = await screen.findByRole('button', {
      name: 'Renew unavailable: Maximum renewal limit reached (2 of 2 renewals used)',
    });
    expect(renew).toBeDisabled();
    expect(screen.getByText('Limit reached')).toBeInTheDocument();
  });

  it('renews from the dialog using the next-day default due date', async () => {
    await renderReady({ activeLoans: [makeLoan()] });
    fireEvent.click(
      screen.getByRole('button', { name: 'Return Book / Active Loans' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Renew$/ }));

    const dialog = screen.getByRole('dialog', { name: 'Renew Book' });
    expect(dialogDateInput(dialog)).toHaveValue(
      '2026-06-21',
    );

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirm Renewal' }),
    );

    await waitFor(() =>
      expect(mocks.renewBook).toHaveBeenCalledWith('loan-1', '2026-06-21'),
    );
    expect(
      await screen.findByText(
        'Book renewed successfully. New due date: 2026-06-21 (1/2 renewals used).',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Renew Book' })).toBeNull();
  });
});


describe('IssueReturnPage return dialog', () => {
  async function openReturnDialog(loan = makeLoan()) {
    await renderReady({ activeLoans: [loan] });
    fireEvent.click(
      screen.getByRole('button', { name: 'Return Book / Active Loans' }),
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Process Return' }),
    );
    return screen.getByRole('dialog', { name: 'Process Book Return' });
  }

  it('processes a good return without resolution or charge arguments', async () => {
    const dialog = await openReturnDialog();
    expect(within(dialog).getByText('No condition-related charge'))
      .toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirm Return' }),
    );

    await waitFor(() =>
      expect(mocks.returnBookWithCondition).toHaveBeenCalledWith(
        'loan-1',
        'good',
        undefined,
        undefined,
      ),
    );
    expect(
      await screen.findByText(
        'Book returned successfully. No condition-related charge.',
      ),
    ).toBeInTheDocument();
  });

  it('requires a positive librarian amount for minor damage and passes it through', async () => {
    const dialog = await openReturnDialog();
    fireEvent.change(returnConditionSelect(dialog), {
      target: { value: 'minor_damage' },
    });

    expect(within(dialog).getByText('₹500.00')).toBeInTheDocument();
    expect(within(dialog).getByText('₹250.00')).toBeInTheDocument();
    const amount = within(dialog).getByPlaceholderText('Enter amount');
    const confirm = within(dialog).getByRole('button', {
      name: 'Confirm Return',
    });
    expect(confirm).toBeDisabled();

    fireEvent.change(amount, { target: { value: '175' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(mocks.returnBookWithCondition).toHaveBeenCalledWith(
        'loan-1',
        'minor_damage',
        undefined,
        175,
      ),
    );
    expect(
      await screen.findByText(
        'Book return processed. Librarian-assessed amount: ₹175.00.',
      ),
    ).toBeInTheDocument();
  });

  it('requires resolution and a positive amount for a charged major-damage return', async () => {
    const dialog = await openReturnDialog();
    fireEvent.change(returnConditionSelect(dialog), {
      target: { value: 'major_damage' },
    });

    const confirm = within(dialog).getByRole('button', {
      name: 'Confirm Return',
    });
    expect(confirm).toBeDisabled();

    fireEvent.click(within(dialog).getByRole('button', { name: /Charge Student/ }));
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByPlaceholderText('Enter amount'), {
      target: { value: '400' },
    });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(mocks.returnBookWithCondition).toHaveBeenCalledWith(
        'loan-1',
        'major_damage',
        'charge',
        400,
      ),
    );
    expect(
      await screen.findByText(
        'Book return processed. Librarian-assessed charge: ₹400.00.',
      ),
    ).toBeInTheDocument();
  });
});


describe('IssueReturnPage replacement returns and history', () => {
  async function openReturnDialog() {
    await renderReady({ activeLoans: [makeLoan()] });
    fireEvent.click(
      screen.getByRole('button', { name: 'Return Book / Active Loans' }),
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Process Return' }),
    );
    return screen.getByRole('dialog', { name: 'Process Book Return' });
  }

  it('requires verification and accession details before replacement confirmation', async () => {
    const dialog = await openReturnDialog();
    fireEvent.change(returnConditionSelect(dialog), {
      target: { value: 'lost' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Replace Book/ }));

    const confirm = within(dialog).getByRole('button', {
      name: 'Confirm Return',
    });
    expect(confirm).toBeDisabled();

    fireEvent.click(
      replacementCheckbox(dialog),
    );
    expect(confirm).toBeDisabled();
    fireEvent.change(
      replacementAccessionInput(dialog),
      { target: { value: 'ACC-NEW' } },
    );
    expect(confirm).toBeEnabled();
  });

  it('creates and audits a verified replacement copy after a replace return', async () => {
    const dialog = await openReturnDialog();
    fireEvent.change(returnConditionSelect(dialog), {
      target: { value: 'major_damage' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Replace Book/ }));
    fireEvent.click(
      replacementCheckbox(dialog),
    );
    fireEvent.change(
      replacementAccessionInput(dialog),
      { target: { value: 'ACC-NEW' } },
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirm Return' }),
    );

    await waitFor(() =>
      expect(mocks.returnBookWithCondition).toHaveBeenCalledWith(
        'loan-1',
        'major_damage',
        'replace',
        undefined,
      ),
    );
    await waitFor(() =>
      expect(mocks.createBookCopy).toHaveBeenCalledWith('book-1', {
        accession_number: 'ACC-NEW',
        barcode: null,
        status: 'available',
        condition: 'new',
        replacement_price: 500,
        location: 'Shelf A',
        acquired_date: TODAY,
      }),
    );
    expect(mocks.createAuditLog).toHaveBeenCalledWith({
      action: 'verify_replacement_copy',
      entity_type: 'book_copy',
      entity_id: 'copy-replacement',
      details: expect.objectContaining({
        loan_id: 'loan-1',
        replaced_copy_id: 'copy-1',
        replacement_accession_number: 'ACC-NEW',
      }),
    });
    expect(
      await screen.findByText(/Replacement copy ACC-NEW verified/),
    ).toBeInTheDocument();
  });

  it('reports a pending replacement when copy creation fails after the return', async () => {
    mocks.createBookCopy.mockRejectedValueOnce(new Error('Duplicate accession'));
    const dialog = await openReturnDialog();
    fireEvent.change(returnConditionSelect(dialog), {
      target: { value: 'lost' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Replace Book/ }));
    fireEvent.click(
      replacementCheckbox(dialog),
    );
    fireEvent.change(
      replacementAccessionInput(dialog),
      { target: { value: 'ACC-NEW' } },
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirm Return' }),
    );

    await waitFor(() =>
      expect(mocks.returnBookWithCondition).toHaveBeenCalledWith(
        'loan-1',
        'lost',
        'replace',
        undefined,
      ),
    );
    expect(mocks.createBookCopy).toHaveBeenCalledWith('book-1', {
      accession_number: 'ACC-NEW',
      barcode: null,
      status: 'available',
      condition: 'new',
      replacement_price: 500,
      location: 'Shelf A',
      acquired_date: TODAY,
    });
    await waitFor(() =>
      expect(mocks.createAuditLog).toHaveBeenCalledWith({
        action: 'replacement_copy_pending',
        entity_type: 'loan',
        entity_id: 'loan-1',
        details: expect.objectContaining({
          attempted_accession_number: 'ACC-NEW',
          error: 'Duplicate accession',
        }),
      }),
    );
  });

  it('keeps the return dialog open and shows the error when the return service fails', async () => {
    mocks.returnBookWithCondition.mockRejectedValue(
      new Error('Return could not be processed'),
    );
    const dialog = await openReturnDialog();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirm Return' }),
    );

    expect(
      await screen.findByText('Return could not be processed'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('dialog', { name: 'Process Book Return' }),
    ).toBeInTheDocument();
  });

  it('filters loan history by search and status', async () => {
    const returned = makeLoan({
      id: 'history-returned',
      status: 'returned',
      returned_at: '2026-06-10T00:00:00.000Z',
    });
    const lost = makeLoan({
      id: 'history-lost',
      status: 'lost',
      book_copy: {
        ...makeCopy({ id: 'copy-lost', accession_number: 'ACC-LOST' }),
        book: makeBook({ id: 'book-lost', title: 'Lost Tales', copies: [] }),
      },
    });
    await renderReady({ loanHistory: [returned, lost] });

    fireEvent.click(screen.getByRole('button', { name: 'Loan History' }));
    expect(await screen.findByText('Algorithms')).toBeInTheDocument();
    expect(screen.getByText('Lost Tales')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter loan history by status'), {
      target: { value: 'lost' },
    });
    expect(screen.queryByText('Algorithms')).not.toBeInTheDocument();
    expect(screen.getByText('Lost Tales')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter loan history by status'), {
      target: { value: 'all' },
    });
    fireEvent.change(screen.getByLabelText('Search loan history'), {
      target: { value: 'missing title' },
    });
    expect(await screen.findByText('No matching loans')).toBeInTheDocument();
  });
});


describe('IssueReturnPage return-tab scan matching', () => {
  it('selects a single matching loan on Enter and opens the return dialog', async () => {
    await renderReady({ activeLoans: [makeLoan()] });
    fireEvent.click(
      screen.getByRole('button', { name: 'Return Book / Active Loans' }),
    );
    await screen.findByText('Algorithms');

    const search = screen.getByLabelText('Search active loans');
    fireEvent.change(search, { target: { value: '9780262033848' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    await waitFor(() =>
      expect(
        screen.getByRole('dialog', { name: 'Process Book Return' }),
      ).toBeInTheDocument(),
    );
    expect(
      await screen.findByText(/Return ready for "Algorithms"/),
    ).toBeInTheDocument();
  });

  it('shows info toast and filters list when multiple loans match a scan', async () => {
    await renderReady({
      activeLoans: [makeLoan({ id: 'loan-a' }), makeLoan({ id: 'loan-b' })],
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Return Book / Active Loans' }),
    );
    await screen.findByText('2 active loans');

    const search = screen.getByLabelText('Search active loans');
    fireEvent.change(search, { target: { value: 'Algorithms' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(
      await screen.findByText(/2 loans match scan/),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Algorithms')).toHaveLength(2);
  });

  it('shows error toast when no loan matches a scan', async () => {
    await renderReady({ activeLoans: [makeLoan()] });
    fireEvent.click(
      screen.getByRole('button', { name: 'Return Book / Active Loans' }),
    );

    const search = screen.getByLabelText('Search active loans');
    fireEvent.change(search, { target: { value: 'no such book' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(
      await screen.findByText(/No active loan found for scan/),
    ).toBeInTheDocument();
  });

  it('opens the Barcode Scanner dialog from the return camera button', async () => {
    await renderReady({ activeLoans: [makeLoan()] });
    fireEvent.click(
      screen.getByRole('button', { name: 'Return Book / Active Loans' }),
    );
    await screen.findByText('Algorithms');

    fireEvent.click(
      screen.getByRole('button', { name: 'Scan loan barcode / member ID' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Barcode Scanner' }),
    ).toBeInTheDocument();
  });
});

