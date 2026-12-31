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

const mocks = vi.hoisted(() => ({
  profile: { id: 'librarian-1', role: 'librarian' } as {
    id: string;
    role: string;
  } | null,
  getBooks: vi.fn(),
  getAuthors: vi.fn(),
  getCategories: vi.fn(),
  getPendingReservationBookIds: vi.fn(),
  importBooks: vi.fn(),
  createBook: vi.fn(),
  updateBook: vi.fn(),
  deleteBook: vi.fn(),
  createBookCopy: vi.fn(),
  updateBookCopy: vi.fn(),
  deleteBookCopy: vi.fn(),
  createBookCopies: vi.fn(),
  createAuthor: vi.fn(),
  createCategory: vi.fn(),
  createAuditLog: vi.fn(),
  downloadCsv: vi.fn(),
  downloadTextFile: vi.fn(),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ profile: mocks.profile }),
}));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

vi.mock('@/services/books', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/books')>();
  return {
    ...actual,
    getBooks: mocks.getBooks,
    getAuthors: mocks.getAuthors,
    getCategories: mocks.getCategories,
    importBooks: mocks.importBooks,
    createBook: mocks.createBook,
    updateBook: mocks.updateBook,
    deleteBook: mocks.deleteBook,
    createBookCopy: mocks.createBookCopy,
    updateBookCopy: mocks.updateBookCopy,
    deleteBookCopy: mocks.deleteBookCopy,
    createBookCopies: mocks.createBookCopies,
    createAuthor: mocks.createAuthor,
    createCategory: mocks.createCategory,
  };
});

vi.mock('@/services/reservations', () => ({
  getPendingReservationBookIds: mocks.getPendingReservationBookIds,
}));

vi.mock('@/services/auditLogs', () => ({
  createAuditLog: mocks.createAuditLog,
}));

vi.mock('@/lib/csv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/csv')>();
  return {
    ...actual,
    downloadCsv: mocks.downloadCsv,
    downloadTextFile: mocks.downloadTextFile,
  };
});

import { BooksPage } from '@/pages/BooksPage';
import type { Author, BookCopy, BookWithDetails, Category } from '@/types';

const TODAY = '2026-06-15';

function makeAuthor(overrides: Partial<Author> = {}): Author {
  return {
    id: 'author-1',
    name: 'Thomas Cormen',
    bio: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: 'cat-cs',
    name: 'Computer Science',
    description: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  };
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
    category_id: 'cat-cs',
    shelf_location: 'QA76',
    cover_url: null,
    created_at: '',
    updated_at: '',
    category: makeCategory(),
    authors: [makeAuthor()],
    copies: [makeCopy()],
    copyCounts: { total: 1, available: 1, issued: 0, reserved: 0, unavailable: 0 },
    ...overrides,
  };
}

function makeSecondBook(): BookWithDetails {
  return makeBook({
    id: 'book-2',
    book_code: 'CB0002',
    isbn: '9780134757247',
    title: 'Database Systems',
    book_type: 'Fiction',
    publisher: 'Pearson',
    category_id: 'cat-fic',
    category: makeCategory({ id: 'cat-fic', name: 'Fiction' }),
    authors: [makeAuthor({ id: 'author-2', name: 'Jennifer Widom' })],
    copies: [
      makeCopy({
        id: 'copy-2',
        book_id: 'book-2',
        accession_number: 'ACC-002',
        barcode: 'BAR-002',
        status: 'issued',
      }),
    ],
    copyCounts: { total: 1, available: 0, issued: 1, reserved: 0, unavailable: 0 },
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

function mockLoadCatalog({
  books = [] as BookWithDetails[],
  authors = [makeAuthor()] as Author[],
  categories = [makeCategory()] as Category[],
  pendingReservationBookIds = [] as string[],
}: {
  books?: BookWithDetails[];
  authors?: Author[];
  categories?: Category[];
  pendingReservationBookIds?: string[];
} = {}) {
  mocks.getBooks.mockResolvedValue(books);
  mocks.getAuthors.mockResolvedValue(authors);
  mocks.getCategories.mockResolvedValue(categories);
  mocks.getPendingReservationBookIds.mockResolvedValue(
    pendingReservationBookIds,
  );
}

function renderWithToast(ui: JSX.Element) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}

async function renderReady(
  options: Parameters<typeof mockLoadCatalog>[0] = {},
) {
  mockLoadCatalog(options);
  renderWithToast(<BooksPage />);
  await screen.findByRole('button', { name: 'Refresh catalog' });
}

function exportButton() {
  return screen.getByRole('button', { name: /Export CSV/ });
}

// jsdom's File.text() does not resolve reliably under fake timers, so
// stub it per file with the intended CSV content.
function csvFile(name: string, content: string): File {
  const file = new File([content], name, { type: 'text/csv' });
  Object.defineProperty(file, 'text', {
    configurable: true,
    value: () => Promise.resolve(content),
  });
  return file;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  mocks.profile = { id: 'librarian-1', role: 'librarian' };
  mocks.downloadCsv.mockReturnValue(`books-${TODAY}.csv`);
  mocks.downloadTextFile.mockReturnValue(undefined);
  mocks.createAuditLog.mockResolvedValue(undefined);
  mocks.importBooks.mockResolvedValue({
    totalRows: 0,
    createdCount: 0,
    failureCount: 0,
    results: [],
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  mockLoadCatalog();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});


describe('BooksPage catalog loading', () => {
  it('shows the skeleton table while the catalog loads', async () => {
    const pending = deferred<BookWithDetails[]>();
    mocks.getBooks.mockReturnValue(pending.promise);

    renderWithToast(<BooksPage />);

    expect(screen.getByRole('table')).toBeInTheDocument();

    pending.resolve([]);
    await waitFor(() =>
      expect(screen.queryByRole('table')).not.toBeInTheDocument(),
    );
  });

  it('shows an error banner when loading fails', async () => {
    mocks.getBooks.mockRejectedValue(new Error('Catalog unavailable'));

    renderWithToast(<BooksPage />);

    expect(
      await screen.findByText('Catalog unavailable'),
    ).toBeInTheDocument();
  });

  it('shows the empty state when there are no books', async () => {
    renderWithToast(<BooksPage />);

    expect(await screen.findByText('No books found')).toBeInTheDocument();
    expect(exportButton()).toBeDisabled();
  });
});

describe('BooksPage catalog rows', () => {
  it('renders catalog rows with copy, status, and availability', async () => {
    const noCopy = makeBook({
      id: 'book-nocopy',
      book_code: 'CB0099',
      title: 'Orphan Title',
      copies: [],
      copyCounts: { total: 0, available: 0, issued: 0, reserved: 0, unavailable: 0 },
    });
    await renderReady({ books: [makeBook(), noCopy] });

    expect(await screen.findByText('Algorithms')).toBeInTheDocument();
    expect(screen.getByText('CB0001')).toBeInTheDocument();
    expect(screen.getByText('ACC-001')).toBeInTheDocument();
    expect(screen.getAllByText('Thomas Cormen')).toHaveLength(2);
    expect(
      screen.getAllByText('Available', { selector: 'span' }),
    ).toHaveLength(2);
    expect(screen.getByText('Orphan Title')).toBeInTheDocument();
    expect(screen.getByText('No physical copy')).toBeInTheDocument();
    expect(screen.getByText('No copies')).toBeInTheDocument();
    expect(screen.getByText(/2 titles/)).toBeInTheDocument();
  });
});


describe('BooksPage role gating', () => {
  it('shows import and add actions for librarians', async () => {
    await renderReady({ books: [makeBook()] });

    expect(
      await screen.findByRole('button', { name: /Import books/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Add book/ }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: 'Edit book' }),
    ).toHaveLength(1);
  });

  it('hides management actions for students', async () => {
    mocks.profile = { id: 'student-1', role: 'student' };
    await renderReady({ books: [makeBook()] });

    expect(await screen.findByText('Algorithms')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Import books/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Add book/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Edit book' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete book' }),
    ).not.toBeInTheDocument();
  });
});


describe('BooksPage filtered export', () => {
  it('exports only rows matching the search filter and audits the export', async () => {
    await renderReady({ books: [makeBook(), makeSecondBook()] });

    fireEvent.change(screen.getByLabelText('Search books'), {
      target: { value: 'Database' },
    });
    expect(screen.queryByText('Algorithms')).not.toBeInTheDocument();

    fireEvent.click(exportButton());

    expect(mocks.downloadCsv).toHaveBeenCalledWith(
      'books',
      expect.arrayContaining(['Book ID', 'Title', 'Copy Status']),
      [
        expect.arrayContaining([
          'CB0002',
          'Database Systems',
          'Jennifer Widom',
          'ACC-002',
          'Issued',
        ]),
      ],
    );
    expect(
      await screen.findByText(
        `Exported 1 row to CSV (books-${TODAY}.csv).`,
      ),
    ).toBeInTheDocument();
    expect(mocks.createAuditLog).toHaveBeenCalledWith({
      action: 'export_csv',
      entity_type: 'book',
      entity_id: null,
      details: {
        filename: `books-${TODAY}.csv`,
        row_count: 1,
        filters: {
          query: 'Database',
          categoryId: '',
          bookType: 'all',
          status: 'all',
          availability: 'all',
        },
      },
    });
  });

  it('filters by copy status', async () => {
    const held = makeBook({
      id: 'book-held',
      book_code: 'CB0010',
      title: 'Held Title',
      copies: [
        makeCopy({
          id: 'copy-held',
          book_id: 'book-held',
          accession_number: 'ACC-010',
          status: 'available',
        }),
      ],
      copyCounts: { total: 1, available: 1, issued: 0, reserved: 0, unavailable: 0 },
    });
    const algorithms = makeBook({
      id: 'book-alg',
      book_code: 'CB0001',
      title: 'Algorithms',
      copies: [
        makeCopy({
          id: 'copy-1',
          book_id: 'book-alg',
          accession_number: 'ACC-001',
          status: 'issued',
        }),
      ],
      copyCounts: { total: 1, available: 0, issued: 1, reserved: 0, unavailable: 0 },
    });
    await renderReady({
      books: [algorithms, held],
    });

    fireEvent.change(screen.getByLabelText('Filter by copy status'), {
      target: { value: 'available' },
    });

    expect(await screen.findByText('Held Title')).toBeInTheDocument();
    expect(screen.queryByText('Algorithms')).not.toBeInTheDocument();
  });
});

describe('BooksPage bulk import validation', () => {
  async function openImporter() {
    await renderReady();
    fireEvent.click(
      await screen.findByRole('button', { name: /Import books/ }),
    );
    return screen.getByRole('dialog', { name: 'Bulk book import' });
  }

  function fileInput(dialog: HTMLElement) {
    return within(dialog).getByLabelText('Upload book import CSV');
  }

  function uploadCsv(dialog: HTMLElement, name: string, content: string) {
    fireEvent.change(fileInput(dialog), {
      target: {
        files: [csvFile(name, content)],
      },
    });
  }

  it('previews valid rows and enables import', async () => {
    const dialog = await openImporter();

    uploadCsv(
      dialog,
      'books.csv',
      'title,category,authors\nDune,Science Fiction,New Author\n',
    );

    expect(
      await within(dialog).findByText(/books\.csv/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/all rows valid/)).toBeInTheDocument();
    expect(within(dialog).getByText(/1 new category/)).toBeInTheDocument();
    expect(within(dialog).getByText(/1 new author/)).toBeInTheDocument();
    expect(within(dialog).getAllByText('Ready')).toHaveLength(1);
    expect(
      within(dialog).getByRole('button', { name: 'Import 1 book' }),
    ).toBeEnabled();
  });

  it('shows row errors and blocks import when validation fails', async () => {
    const dialog = await openImporter();

    uploadCsv(
      dialog,
      'bad.csv',
      'title,isbn\n,not-an-isbn\nValid Title,9780134757247\n',
    );

    expect(
      await within(dialog).findByText(/1 invalid/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Title is required.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('ISBN must be a valid ISBN-10 or ISBN-13.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Fix all invalid rows and upload the corrected CSV. No books will be imported while validation errors exist.',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Import 2 books' }),
    ).toBeDisabled();
    expect(mocks.importBooks).not.toHaveBeenCalled();
  });

  it('rejects non-CSV files', async () => {
    const dialog = await openImporter();

    uploadCsv(dialog, 'books.xlsx', 'title\nDune\n');

    expect(
      await within(dialog).findByText(
        'Please upload a CSV file. Excel import is not supported.',
      ),
    ).toBeInTheDocument();
  });

  it('rejects a CSV without book rows', async () => {
    const dialog = await openImporter();

    uploadCsv(dialog, 'empty.csv', 'title,isbn\n');

    expect(
      await within(dialog).findByText(
        'The CSV file does not contain any book rows.',
      ),
    ).toBeInTheDocument();
  });

  it('shows an error when the title column is missing', async () => {
    const dialog = await openImporter();

    uploadCsv(dialog, 'wrong.csv', 'name,isbn\nDune,9780134757247\n');

    expect(
      await within(dialog).findByText(
        'Missing required CSV column: title',
      ),
    ).toBeInTheDocument();
  });
});

describe('BooksPage bulk import submission', () => {
  async function openImporterWithValidFile() {
    await renderReady();
    fireEvent.click(
      await screen.findByRole('button', { name: /Import books/ }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Bulk book import' });
    fireEvent.change(
      within(dialog).getByLabelText('Upload book import CSV'),
      {
        target: {
          files: [
            csvFile(
              'books.csv',
              'title,category,authors\nDune,Science Fiction,New Author\n',
            ),
          ],
        },
      },
    );
    await within(dialog).findByText(/all rows valid/);
    return dialog;
  }

  it('imports after confirmation and reports the result', async () => {
    mocks.importBooks.mockResolvedValue({
      totalRows: 1,
      createdCount: 1,
      failureCount: 0,
      results: [{ rowNumber: 2, title: 'Dune', bookId: 'book-new' }],
    });
    const dialog = await openImporterWithValidFile();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Import 1 book' }),
    );

    await waitFor(() =>
      expect(mocks.importBooks).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            title: 'Dune',
            category: 'Science Fiction',
            authors: 'New Author',
          }),
        ],
        expect.objectContaining({
          categories: expect.any(Array),
          authors: expect.any(Array),
          existingIsbns: expect.any(Array),
        }),
      ),
    );
    expect(window.confirm).toHaveBeenCalledWith(
      'Import 1 book to the catalog?',
    );
    expect(
      await screen.findByText('1 of 1 books imported.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(
      await screen.findByText('1 book imported to the catalog.'),
    ).toBeInTheDocument();
  });

  it('shows failed rows when the import partially fails', async () => {
    mocks.importBooks.mockResolvedValue({
      totalRows: 1,
      createdCount: 0,
      failureCount: 1,
      results: [
        {
          rowNumber: 2,
          title: 'Dune',
          error: 'A book with this ISBN already exists.',
        },
      ],
    });
    const dialog = await openImporterWithValidFile();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Import 1 book' }),
    );

    expect(
      await screen.findByText('0 of 1 books imported. 1 row(s) failed.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('A book with this ISBN already exists.'),
    ).toBeInTheDocument();
  });

  it('does not import when confirmation is declined', async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    const dialog = await openImporterWithValidFile();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Import 1 book' }),
    );

    await waitFor(() => expect(window.confirm).toHaveBeenCalled());
    expect(mocks.importBooks).not.toHaveBeenCalled();
  });

  it('shows an error when the import service rejects', async () => {
    mocks.importBooks.mockRejectedValue(new Error('Import service down'));
    const dialog = await openImporterWithValidFile();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Import 1 book' }),
    );

    expect(
      await within(dialog).findByText('Import service down'),
    ).toBeInTheDocument();
  });

  it('downloads the import template', async () => {
    await renderReady();
    fireEvent.click(
      await screen.findByRole('button', { name: /Import books/ }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Bulk book import' });

    fireEvent.click(
      within(dialog).getByRole('button', { name: /Download CSV template/ }),
    );

    expect(mocks.downloadTextFile).toHaveBeenCalledWith(
      'book-import-template.csv',
      expect.stringContaining('title,isbn'),
    );
  });
});
