import { describe, expect, it, vi } from 'vitest';

// The pure helpers under test never touch Supabase; mock the client module
// so importing books.ts does not construct a real client (reads no env).
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import {
  filterBooks,
  isCirculationLocked,
  isValidIsbn,
} from '@/services/books';
import type {
  Author,
  BookCopy,
  BookCopyCounts,
  BookListFilters,
  BookWithDetails,
  Category,
} from '@/types';

const ALL_FILTERS: BookListFilters = {
  query: '',
  categoryId: '',
  bookType: 'all',
  status: 'all',
  availability: 'all',
};

function makeCounts(overrides: Partial<BookCopyCounts> = {}): BookCopyCounts {
  return {
    total: 0,
    available: 0,
    issued: 0,
    reserved: 0,
    unavailable: 0,
    ...overrides,
  };
}

function makeCopy(overrides: Partial<BookCopy> = {}): BookCopy {
  return {
    id: 'copy-1',
    book_id: 'book-1',
    accession_number: 'ACC-001',
    barcode: null,
    status: 'available',
    condition: 'good',
    replacement_price: 0,
    location: null,
    acquired_date: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

function makeBook(overrides: Partial<BookWithDetails> = {}): BookWithDetails {
  return {
    id: 'book-1',
    book_code: 'CB0001',
    isbn: null,
    title: 'Untitled',
    book_type: 'General',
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
    category: null,
    authors: [],
    copies: [],
    copyCounts: makeCounts(),
    ...overrides,
  };
}

const algorithms: BookWithDetails = makeBook({
  id: 'book-algorithms',
  book_code: 'CB1001',
  isbn: '978-0-262-03384-8',
  title: 'Introduction to Algorithms',
  subtitle: 'Third edition',
  publisher: 'MIT Press',
  edition: '3',
  language: 'English',
  shelf_location: 'QA76',
  book_type: 'Textbook',
  category_id: 'cat-cs',
  category: { id: 'cat-cs', name: 'Computer Science' } as Category,
  authors: [{ id: 'a1', name: 'Thomas Cormen' } as Author],
  copies: [
    makeCopy({ id: 'c1', accession_number: 'ACC-100', status: 'available' }),
    makeCopy({ id: 'c2', accession_number: 'ACC-101', status: 'issued' }),
  ],
  copyCounts: makeCounts({ total: 2, available: 1, issued: 1 }),
});

const history: BookWithDetails = makeBook({
  id: 'book-history',
  book_code: 'CB1002',
  title: 'A History of the World',
  book_type: 'Reference',
  copies: [makeCopy({ id: 'c3', status: 'reserved' })],
  copyCounts: makeCounts({ total: 1, reserved: 1 }),
});

const noCopies: BookWithDetails = makeBook({
  id: 'book-empty',
  book_code: 'CB1003',
  title: 'Empty Shelf',
});

const CATALOG: BookWithDetails[] = [algorithms, history, noCopies];

describe('isValidIsbn', () => {
  it.each([
    '9780262033848',
    '978-0-262-03384-8',
    '0 306 40615 2',
    '0-306-40615-2',
    '043978596X',
    '043978596x',
  ])('accepts %s', (value) => {
    expect(isValidIsbn(value)).toBe(true);
  });

  it.each(['', '123456789012', '97802620338481', '978026203384A', 'X306406152'])(
    'rejects %s',
    (value) => {
      expect(isValidIsbn(value)).toBe(false);
    },
  );

  it('is a format check only (no checksum validation)', () => {
    expect(isValidIsbn('1111111111111')).toBe(true);
  });
});

describe('isCirculationLocked', () => {
  it.each([
    ['issued', true],
    ['reserved', true],
    ['available', false],
    ['lost', false],
    ['damaged', false],
    ['maintenance', false],
    ['retired', false],
  ] as const)('returns %s for %s copies', (status, locked) => {
    expect(isCirculationLocked(status)).toBe(locked);
  });
});

describe('filterBooks', () => {
  it('returns every book when filters are neutral', () => {
    expect(filterBooks(CATALOG, ALL_FILTERS)).toHaveLength(3);
  });

  it('filters by category id', () => {
    expect(
      filterBooks(CATALOG, { ...ALL_FILTERS, categoryId: 'cat-cs' }).map(
        (b) => b.id,
      ),
    ).toEqual(['book-algorithms']);
  });

  it('filters by book type', () => {
    expect(
      filterBooks(CATALOG, { ...ALL_FILTERS, bookType: 'Reference' }).map(
        (b) => b.id,
      ),
    ).toEqual(['book-history']);
  });

  it('matches a copy status when any copy has it', () => {
    expect(
      filterBooks(CATALOG, { ...ALL_FILTERS, status: 'issued' }).map(
        (b) => b.id,
      ),
    ).toEqual(['book-algorithms']);
    expect(
      filterBooks(CATALOG, { ...ALL_FILTERS, status: 'reserved' }).map(
        (b) => b.id,
      ),
    ).toEqual(['book-history']);
  });

  it('applies availability filters', () => {
    expect(
      filterBooks(CATALOG, { ...ALL_FILTERS, availability: 'available' }).map(
        (b) => b.id,
      ),
    ).toEqual(['book-algorithms']);
    expect(
      filterBooks(CATALOG, { ...ALL_FILTERS, availability: 'issued' }).map(
        (b) => b.id,
      ),
    ).toEqual(['book-algorithms']);
    // 'unavailable' means available === 0, so it also matches books with
    // copies that are merely reserved, and books with no copies at all.
    expect(
      filterBooks(CATALOG, {
        ...ALL_FILTERS,
        availability: 'unavailable',
      }).map((b) => b.id),
    ).toEqual(['book-history', 'book-empty']);
  });

  it('searches title, author, category, and copy fields case-insensitively', () => {
    const byQuery = (query: string) =>
      filterBooks(CATALOG, { ...ALL_FILTERS, query }).map((b) => b.id);

    expect(byQuery('algorithms')).toEqual(['book-algorithms']);
    expect(byQuery('  CORMEN ')).toEqual(['book-algorithms']);
    expect(byQuery('computer science')).toEqual(['book-algorithms']);
    expect(byQuery('acc-101')).toEqual(['book-algorithms']);
    expect(byQuery('cb1002')).toEqual(['book-history']);
    expect(byQuery('no-such-thing')).toEqual([]);
  });

  it('combines filters', () => {
    expect(
      filterBooks(CATALOG, {
        ...ALL_FILTERS,
        query: 'history',
        availability: 'available',
      }),
    ).toEqual([]);
  });

  it('does not mutate the input array', () => {
    const input = [...CATALOG];
    filterBooks(input, { ...ALL_FILTERS, query: 'algorithms' });
    expect(input).toEqual(CATALOG);
  });
});


import {
  validateBookImportRows,
  type BookImportContext,
  type BookImportRowInput,
} from '@/services/books';

const importContext: BookImportContext = {
  categories: [
    { id: 'cat-cs', name: 'Computer Science' } as Category,
    { id: 'cat-qa', name: 'QA' } as Category,
  ],
  authors: [{ id: 'a1', name: 'Thomas Cormen' } as Author],
  existingIsbns: ['978-0-262-03384-8', null],
};

describe('validateBookImportRows', () => {
  it('accepts a minimal valid row and numbers it from row 2', () => {
    const [row] = validateBookImportRows([{ title: '  Dune ' }], importContext);
    expect(row.title).toBe('Dune');
    expect(row.rowNumber).toBe(2);
    expect(row.errors).toEqual([]);
    expect(row.bookType).toBe('General');
    expect(row.isbn).toBeNull();
    expect(row.categoryName).toBeNull();
    expect(row.categoryIsNew).toBe(false);
    expect(row.authorNames).toEqual([]);
  });

  it('requires a title', () => {
    for (const input of [{}, { title: '   ' }] as BookImportRowInput[]) {
      const [row] = validateBookImportRows([input], importContext);
      expect(row.errors).toContain('Title is required.');
    }
  });

  it('validates ISBN format', () => {
    const [row] = validateBookImportRows(
      [{ title: 'T', isbn: 'not-an-isbn' }],
      importContext,
    );
    expect(row.errors).toContain('ISBN must be a valid ISBN-10 or ISBN-13.');
  });

  it('flags ISBNs already in the catalog, ignoring hyphenation and nulls', () => {
    const [row] = validateBookImportRows(
      [{ title: 'T', isbn: '9780262033848' }],
      importContext,
    );
    expect(row.errors).toContain(
      'A book with this ISBN already exists in the catalog.',
    );
  });

  it('flags duplicate ISBNs within the file on later rows only', () => {
    const rows = validateBookImportRows(
      [
        { title: 'One', isbn: '978-1-4028-9462-6' },
        { title: 'Two', isbn: '9781402894626' },
      ],
      importContext,
    );
    expect(rows[0].errors).toEqual([]);
    expect(rows[1].errors).toContain('Duplicate ISBN in this CSV.');
    expect(rows[1].rowNumber).toBe(3);
  });

  it('validates publication year when present', () => {
    const errorsFor = (year: string) =>
      validateBookImportRows(
        [{ title: 'T', publication_year: year }],
        importContext,
      )[0].errors;

    expect(errorsFor('999')).toContain(
      'Publication year must be between 1000 and 3000.',
    );
    expect(errorsFor('3001')).toContain(
      'Publication year must be between 1000 and 3000.',
    );
    expect(errorsFor('1000')).toEqual([]);
    expect(errorsFor('2024')).toEqual([]);
    expect(errorsFor('')).toEqual([]);
    expect(errorsFor('20x4')).toContain(
      'Publication year must be a whole number.',
    );
  });

  it('validates pages when present', () => {
    const errorsFor = (pages: string) =>
      validateBookImportRows([{ title: 'T', pages }], importContext)[0].errors;

    expect(errorsFor('0')).toContain('Pages must be greater than zero.');
    expect(errorsFor('-3')).toContain('Pages must be a whole number.');
    expect(errorsFor('12.5')).toContain('Pages must be a whole number.');
    expect(errorsFor('250')).toEqual([]);
  });

  it('maps book type synonyms case-insensitively and defaults to General', () => {
    const typeFor = (value: string) =>
      validateBookImportRows(
        [{ title: 'T', book_type: value }],
        importContext,
      )[0];

    expect(typeFor('textbook').bookType).toBe('Textbook');
    expect(typeFor(' Non-Fiction ').bookType).toBe('Non-Fiction');
    expect(typeFor('nonfiction').bookType).toBe('Non-Fiction');
    expect(typeFor('competitive exam').bookType).toBe('Competitive Exam');
    expect(typeFor('').bookType).toBe('General');
  });

  it('reports unknown book types with the valid list', () => {
    const [row] = validateBookImportRows(
      [{ title: 'T', book_type: 'poetry' }],
      importContext,
    );
    expect(row.bookType).toBe('General');
    expect(row.errors[0]).toContain('Unknown book type "poetry"');
    expect(row.errors[0]).toContain('Textbook');
  });

  it('distinguishes known from new categories case-insensitively', () => {
    const [known] = validateBookImportRows(
      [{ title: 'T', category: 'computer science' }],
      importContext,
    );
    expect(known.categoryName).toBe('computer science');
    expect(known.categoryIsNew).toBe(false);

    const [added] = validateBookImportRows(
      [{ title: 'T', category: ' Mathematics ' }],
      importContext,
    );
    expect(added.categoryName).toBe('Mathematics');
    expect(added.categoryIsNew).toBe(true);
  });

  it('splits authors on semicolons and separates new authors', () => {
    const [row] = validateBookImportRows(
      [{ title: 'T', authors: 'Thomas Cormen; ; New Person ' }],
      importContext,
    );
    expect(row.authorNames).toEqual(['Thomas Cormen', 'New Person']);
    expect(row.newAuthorNames).toEqual(['New Person']);
    expect(row.errors).toEqual([]);
  });

  it('accumulates multiple errors in a single row', () => {
    const [row] = validateBookImportRows(
      [{ isbn: 'bad', publication_year: '5' }],
      importContext,
    );
    expect(row.errors).toContain('Title is required.');
    expect(row.errors).toContain('ISBN must be a valid ISBN-10 or ISBN-13.');
    expect(row.errors).toContain(
      'Publication year must be between 1000 and 3000.',
    );
  });

  it('returns an empty array for no rows', () => {
    expect(validateBookImportRows([], importContext)).toEqual([]);
  });
});

