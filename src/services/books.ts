import { supabase } from '@/lib/supabase';
import { createAuditLog } from '@/services/auditLogs';
import type {
  Author,
  Book,
  BookAvailabilityFilter,
  BookCopy,
  BookCopyCondition,
  BookCopyCounts,
  BookCopyStatus,
  BookCopyWriteInput,
  BookListFilters,
  BookType,
  BookWithDetails,
  BookWriteInput,
  Category,
} from '@/types';

const BOOK_SELECT = `
  id,
  book_code,
  isbn,
  title,
  book_type,
  subtitle,
  description,
  publisher,
  publication_year,
  edition,
  language,
  pages,
  category_id,
  shelf_location,
  cover_url,
  created_at,
  updated_at,
  category:categories (
    id,
    name,
    description,
    created_at,
    updated_at
  ),
  book_authors (
    id,
    book_id,
    author_id,
    created_at,
    author:authors (
      id,
      name,
      bio,
      created_at,
      updated_at
    )
  ),
  book_copies (
    id,
    book_id,
    accession_number,
    barcode,
    status,
    condition,
    replacement_price,
    location,
    acquired_date,
    created_at,
    updated_at
  )
`;

export const COPY_STATUSES: BookCopyStatus[] = [
  'available',
  'issued',
  'reserved',
  'lost',
  'damaged',
  'maintenance',
  'retired',
];

export const COPY_CONDITIONS: BookCopyCondition[] = [
  'new',
  'good',
  'fair',
  'damaged',
];

export const CATALOG_COPY_STATUSES: BookCopyStatus[] = [
  'available',
  'lost',
  'damaged',
  'maintenance',
  'retired',
];

export const BOOK_TYPES: BookType[] = [
  'Textbook',
  'Reference',
  'Research',
  'Fiction',
  'Non-Fiction',
  'Journal',
  'Magazine',
  'Newspaper',
  'Competitive Exam',
  'General',
];

const CIRCULATION_LOCKED: BookCopyStatus[] = [
  'issued',
  'reserved',
];

export class CatalogError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'CatalogError';
    this.code = code;
  }
}

function unwrapOne<T>(
  value: T | T[] | null | undefined,
): T | null {
  if (value == null) return null;

  return Array.isArray(value)
    ? (value[0] ?? null)
    : value;
}

function blankToNull(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim();

  return trimmed ? trimmed : null;
}

function toUserMessage(
  error: {
    message: string;
    code?: string;
  },
): string {
  const code = error.code ?? '';
  const message = error.message.toLowerCase();

  if (
    code === '23505' ||
    message.includes('duplicate')
  ) {
    if (message.includes('isbn')) {
      return 'A book with this ISBN already exists.';
    }

    if (message.includes('accession')) {
      return 'That accession number is already in use.';
    }

    if (message.includes('barcode')) {
      return 'That barcode is already in use.';
    }

    if (message.includes('categories')) {
      return 'A category with this name already exists.';
    }

    return 'This record already exists.';
  }

  if (
    code === '23503' ||
    message.includes('foreign key')
  ) {
    return 'This item is still linked to other records and cannot be changed that way.';
  }

  if (
    code === '23514' ||
    message.includes('check constraint')
  ) {
    return 'One of the values is outside the allowed range.';
  }

  if (
    code === '42501' ||
    message.includes('row-level security') ||
    message.includes('permission')
  ) {
    return 'You do not have permission to perform this action.';
  }

  if (code === 'PGRST116') {
    return 'The requested record was not found.';
  }

  if (
    message.includes('failed to fetch') ||
    message.includes('network')
  ) {
    return 'Unable to reach the library database. Check your connection and try again.';
  }

  return 'Something went wrong. Please try again.';
}

function throwCatalogError(
  error: {
    message: string;
    code?: string;
  },
): never {
  throw new CatalogError(
    toUserMessage(error),
    error.code,
  );
}

function computeCopyCounts(
  copies: BookCopy[],
): BookCopyCounts {
  const total = copies.length;

  const available = copies.filter(
    (copy) => copy.status === 'available',
  ).length;

  const issued = copies.filter(
    (copy) => copy.status === 'issued',
  ).length;

  const reserved = copies.filter(
    (copy) => copy.status === 'reserved',
  ).length;

  return {
    total,
    available,
    issued,
    reserved,
    unavailable: total - available,
  };
}

interface BookQueryRow extends Book {
  category:
    | Category
    | Category[]
    | null;

  book_authors:
    | Array<{
        id: string;
        book_id: string;
        author_id: string;
        created_at: string;
        author:
          | Author
          | Author[]
          | null;
      }>
    | null;

  book_copies: BookCopy[] | null;
}

function mapBookRow(
  row: BookQueryRow,
): BookWithDetails {
  const copies = [
    ...(row.book_copies ?? []),
  ].sort((a, b) =>
    a.accession_number.localeCompare(
      b.accession_number,
    ),
  );

  const authors = (
    row.book_authors ?? []
  )
    .map((link) =>
      unwrapOne(link.author),
    )
    .filter(
      (
        author,
      ): author is Author =>
        Boolean(author),
    )
    .sort((a, b) =>
      a.name.localeCompare(b.name),
    );

  const book: Book = {
    id: row.id,
    book_code: row.book_code,
    isbn: row.isbn,
    title: row.title,
    book_type: row.book_type,
    subtitle: row.subtitle,
    description: row.description,
    publisher: row.publisher,
    publication_year:
      row.publication_year,
    edition: row.edition,
    language: row.language,
    pages: row.pages,
    category_id: row.category_id,
    shelf_location:
      row.shelf_location,
    cover_url: row.cover_url,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };

  return {
    ...book,
    category: unwrapOne(row.category),
    authors,
    copies,
    copyCounts:
      computeCopyCounts(copies),
  };
}

function matchesAvailability(
  book: BookWithDetails,
  availability: BookAvailabilityFilter,
): boolean {
  if (availability === 'all') {
    return true;
  }

  if (availability === 'available') {
    return (
      book.copyCounts.available > 0
    );
  }

  if (availability === 'issued') {
    return (
      book.copyCounts.issued > 0
    );
  }

  return book.copyCounts.available === 0;
}

export function filterBooks(
  books: BookWithDetails[],
  filters: BookListFilters,
): BookWithDetails[] {
  const query = filters.query.trim().toLowerCase();

  return books.filter((book) => {
    if (
      filters.categoryId &&
      book.category_id !== filters.categoryId
    ) {
      return false;
    }

    if (
      filters.bookType !== 'all' &&
      book.book_type !== filters.bookType
    ) {
      return false;
    }

    if (
      filters.status !== 'all' &&
      !book.copies.some(
        (copy) => copy.status === filters.status,
      )
    ) {
      return false;
    }

    if (
      !matchesAvailability(
        book,
        filters.availability,
      )
    ) {
      return false;
    }

    if (!query) {
      return true;
    }

    const haystack = [
      book.book_code,
      book.id,
      book.title,
      book.subtitle,
      book.isbn,
      book.publisher,
      book.edition,
      book.language,
      book.shelf_location,
      book.category?.name,

      ...book.authors.map(
        (author) => author.name,
      ),

      ...book.copies.flatMap((copy) => [
        copy.accession_number,
        copy.barcode,
        copy.location,
      ]),
    ]
      .filter(
        (value): value is string =>
          typeof value === 'string' &&
          value.trim().length > 0,
      )
      .join(' ')
      .toLowerCase();

    return haystack.includes(query);
  });
}

export function isValidIsbn(
  value: string,
): boolean {
  const normalized = value
    .replace(/[\s-]/g, '')
    .toUpperCase();

  return (
    /^\d{13}$/.test(normalized) ||
    /^\d{9}[\dX]$/.test(normalized)
  );
}

type BookWritePayload = Omit<
  Book,
  'id' | 'created_at' | 'updated_at'
>;

export async function getNextBookCode(): Promise<string> {
  const { data, error } = await supabase
    .from('books')
    .select('book_code')
    .ilike('book_code', 'CB%');

  if (error) {
    throwCatalogError(error);
  }

  let maxNumber = 0;

  for (const row of data ?? []) {
    const value = String(
      (row as { book_code?: unknown }).book_code ?? '',
    ).trim().toUpperCase();

    const match = /^CB(\d+)$/.exec(value);

    if (match) {
      maxNumber = Math.max(
        maxNumber,
        Number(match[1]),
      );
    }
  }

  return `CB${String(maxNumber + 1).padStart(4, '0')}`;
}

function sanitizeBookFields(
  input: BookWriteInput,
  bookCode: string,
): BookWritePayload {
  const normalizedBookCode =
    bookCode.trim().toUpperCase();

  if (!normalizedBookCode) {
    throw new CatalogError(
      'Book ID could not be generated.',
    );
  }

  const title = input.title.trim();

  if (!title) {
    throw new CatalogError(
      'Title is required.',
    );
  }

  const language =
    input.language?.trim() || 'English';

  const isbn = blankToNull(input.isbn);
  const year = input.publication_year ?? null;
  const pages = input.pages ?? null;

  if (isbn && !isValidIsbn(isbn)) {
    throw new CatalogError(
      'Enter a valid ISBN-10 or ISBN-13, or leave the field blank.',
    );
  }

  if (
    year != null &&
    (year < 1000 || year > 3000)
  ) {
    throw new CatalogError(
      'Publication year must be between 1000 and 3000.',
    );
  }

  if (pages != null && pages <= 0) {
    throw new CatalogError(
      'Page count must be greater than zero.',
    );
  }

  return {
    book_code: normalizedBookCode,
    isbn,
    title,
    book_type: input.book_type ?? 'General',
    subtitle: blankToNull(input.subtitle),
    description: blankToNull(input.description),
    publisher: blankToNull(input.publisher),
    publication_year: year,
    edition: blankToNull(input.edition),
    language,
    pages,
    category_id: input.category_id || null,
    shelf_location: blankToNull(input.shelf_location),
    cover_url: blankToNull(input.cover_url),
  };
}

async function replaceBookAuthors(
  bookId: string,
  authorIds: string[],
): Promise<void> {
  const uniqueIds = [
    ...new Set(
      authorIds.filter(Boolean),
    ),
  ];

  const {
    data: currentLinks,
    error: currentError,
  } = await supabase
    .from('book_authors')
    .select('author_id')
    .eq('book_id', bookId);

  if (currentError) {
    throwCatalogError(currentError);
  }

  const currentIds =
    (currentLinks ?? []).map(
      (link) => link.author_id as string,
    );

  const currentSet =
    new Set(currentIds);

  const desiredSet =
    new Set(uniqueIds);

  const addedIds =
    uniqueIds.filter(
      (authorId) =>
        !currentSet.has(authorId),
    );

  const removedIds =
    currentIds.filter(
      (authorId) =>
        !desiredSet.has(authorId),
    );

  if (addedIds.length > 0) {
    const {
      error: insertError,
    } = await supabase
      .from('book_authors')
      .insert(
        addedIds.map(
          (author_id) => ({
            book_id: bookId,
            author_id,
          }),
        ),
      );

    if (insertError) {
      throwCatalogError(insertError);
    }
  }

  if (removedIds.length > 0) {
    const {
      error: deleteError,
    } = await supabase
      .from('book_authors')
      .delete()
      .eq('book_id', bookId)
      .in(
        'author_id',
        removedIds,
      );

    if (deleteError) {
      throwCatalogError(deleteError);
    }
  }
}

export async function getBooks(): Promise<BookWithDetails[]> {
  const { data, error } = await supabase
    .from('books')
    .select(BOOK_SELECT)
    .order('book_code', { ascending: true });

  if (error) throwCatalogError(error);

  return ((data ?? []) as BookQueryRow[]).map(
    mapBookRow,
  );
}

export async function searchBooks(
  filters: BookListFilters,
): Promise<BookWithDetails[]> {
  return filterBooks(
    await getBooks(),
    filters,
  );
}

export async function getBookById(
  id: string,
): Promise<BookWithDetails> {
  const {
    data,
    error,
  } = await supabase
    .from('books')
    .select(BOOK_SELECT)
    .eq('id', id)
    .single();

  if (error) {
    throwCatalogError(error);
  }

  return mapBookRow(
    data as BookQueryRow,
  );
}

export async function getAuthors(): Promise<
  Author[]
> {
  const {
    data,
    error,
  } = await supabase
    .from('authors')
    .select('*')
    .order('name', {
      ascending: true,
    });

  if (error) {
    throwCatalogError(error);
  }

  return (data ?? []) as Author[];
}

export async function getCategories(): Promise<
  Category[]
> {
  const {
    data,
    error,
  } = await supabase
    .from('categories')
    .select('*')
    .order('name', {
      ascending: true,
    });

  if (error) {
    throwCatalogError(error);
  }

  return (data ?? []) as Category[];
}

export async function getBookCopies(
  bookId: string,
): Promise<BookCopy[]> {
  const {
    data,
    error,
  } = await supabase
    .from('book_copies')
    .select('*')
    .eq('book_id', bookId)
    .order('accession_number', {
      ascending: true,
    });

  if (error) {
    throwCatalogError(error);
  }

  return (data ?? []) as BookCopy[];
}

export async function createAuthor(
  name: string,
  bio?: string | null,
): Promise<Author> {
  const trimmed = name.trim();

  if (!trimmed) {
    throw new CatalogError(
      'Author name is required.',
    );
  }

  const {
    data: existing,
    error: existingError,
  } = await supabase
    .from('authors')
    .select('*')
    .ilike('name', trimmed)
    .limit(1);

  if (existingError) {
    throwCatalogError(existingError);
  }

  if (
    existing &&
    existing.length > 0
  ) {
    return existing[0] as Author;
  }

  const {
    data,
    error,
  } = await supabase
    .from('authors')
    .insert({
      name: trimmed,
      bio: blankToNull(bio),
    })
    .select('*')
    .single();

  if (error) {
    throwCatalogError(error);
  }

  return data as Author;
}

export async function createCategory(
  name: string,
  description?: string | null,
): Promise<Category> {
  const trimmed = name.trim();

  if (!trimmed) {
    throw new CatalogError(
      'Category name is required.',
    );
  }

  const {
    data: existing,
    error: existingError,
  } = await supabase
    .from('categories')
    .select('*')
    .ilike('name', trimmed)
    .limit(1);

  if (existingError) {
    throwCatalogError(existingError);
  }

  if (
    existing &&
    existing.length > 0
  ) {
    return existing[0] as Category;
  }

  const {
    data,
    error,
  } = await supabase
    .from('categories')
    .insert({
      name: trimmed,
      description:
        blankToNull(description),
    })
    .select('*')
    .single();

  if (error) {
    throwCatalogError(error);
  }

  return data as Category;
}

export async function createBook(
  input: BookWriteInput,
): Promise<BookWithDetails> {
  const bookCode =
    input.book_code?.trim() ||
    (await getNextBookCode());

  const fields =
    sanitizeBookFields(input, bookCode);

  const {
    data,
    error,
  } = await supabase
    .from('books')
    .insert(fields)
    .select('id')
    .single();

  if (error) {
    throwCatalogError(error);
  }

  const bookId =
    (data as { id: string }).id;

  try {
    await replaceBookAuthors(
      bookId,
      input.authorIds,
    );
  } catch (err) {
    await supabase
      .from('books')
      .delete()
      .eq('id', bookId);

    throw err;
  }

  await createAuditLog({
    action: 'create_book',
    entity_type: 'book',
    entity_id: bookId,
    details: { book_code: fields.book_code, title: fields.title },
  });

  return getBookById(bookId);
}

export async function updateBook(
  id: string,
  input: BookWriteInput,
): Promise<BookWithDetails> {
  const currentBook =
    await getBookById(id);

  const fields =
    sanitizeBookFields(
      input,
      input.book_code?.trim() ||
        currentBook.book_code,
    );

  const {
    error,
  } = await supabase
    .from('books')
    .update(fields)
    .eq('id', id);

  if (error) {
    throwCatalogError(error);
  }

  await replaceBookAuthors(
    id,
    input.authorIds,
  );

  await createAuditLog({
    action: 'update_book',
    entity_type: 'book',
    entity_id: id,
    details: { book_code: fields.book_code, title: fields.title },
  });

  return getBookById(id);
}

export async function deleteBook(
  id: string,
): Promise<void> {
  const copies =
    await getBookCopies(id);

  const { data: bookRow } = await supabase
    .from('books')
    .select('book_code, title')
    .eq('id', id)
    .maybeSingle();

  const bookDetails = bookRow as
    | { book_code: string; title: string }
    | null;

  if (
    copies.some((copy) =>
      CIRCULATION_LOCKED.includes(
        copy.status,
      ),
    )
  ) {
    throw new CatalogError(
      'This title cannot be removed while copies are issued or reserved. Complete circulation first.',
    );
  }

  const {
    error,
  } = await supabase
    .from('books')
    .delete()
    .eq('id', id);

  if (error) {
    if (
      error.code === '23503' ||
      error.message
        .toLowerCase()
        .includes('foreign key')
    ) {
      throw new CatalogError(
        'This title cannot be deleted because copies are still linked to circulation records.',
      );
    }

    throwCatalogError(error);
  }

  await createAuditLog({
    action: 'delete_book',
    entity_type: 'book',
    entity_id: id,
    details: bookDetails
      ? {
          book_code: bookDetails.book_code,
          title: bookDetails.title,
        }
      : null,
  });
}

function sanitizeCopyInput(
  input: BookCopyWriteInput,
): Omit<
  BookCopy,
  'id' |
    'book_id' |
    'created_at' |
    'updated_at'
> {
  const accession_number =
    input.accession_number.trim();

  if (!accession_number) {
    throw new CatalogError(
      'Accession number is required.',
    );
  }

  if (
    !COPY_STATUSES.includes(
      input.status,
    )
  ) {
    throw new CatalogError(
      'That copy status is not valid.',
    );
  }

  if (
    !COPY_CONDITIONS.includes(
      input.condition,
    )
  ) {
    throw new CatalogError(
      'That copy condition is not valid.',
    );
  }

  const replacementPrice =
    Number(input.replacement_price);

  if (
    !Number.isFinite(replacementPrice) ||
    replacementPrice < 0
  ) {
    throw new CatalogError(
      'Replacement price must be zero or greater.',
    );
  }

  return {
    accession_number,
    barcode:
      blankToNull(input.barcode),
    status: input.status,
    condition: input.condition,
    replacement_price:
      replacementPrice,
    location:
      blankToNull(input.location),
    acquired_date:
      blankToNull(input.acquired_date),
  };
}

export async function createBookCopy(
  bookId: string,
  input: BookCopyWriteInput,
): Promise<BookCopy> {
  if (
    CIRCULATION_LOCKED.includes(
      input.status,
    )
  ) {
    throw new CatalogError(
      'New copies must be added as available. Issue and reserve from circulation.',
    );
  }

  if (
    !CATALOG_COPY_STATUSES.includes(
      input.status,
    )
  ) {
    throw new CatalogError(
      'That copy status is not available in the catalog.',
    );
  }

  const fields =
    sanitizeCopyInput(input);

  const {
    data,
    error,
  } = await supabase
    .from('book_copies')
    .insert({
      ...fields,
      book_id: bookId,
    })
    .select('*')
    .single();

  if (error) {
    throwCatalogError(error);
  }

  return data as BookCopy;
}

export async function createBookCopies(
  bookId: string,
  inputs: BookCopyWriteInput[],
): Promise<BookCopy[]> {
  if (inputs.length === 0) {
    throw new CatalogError(
      'Add at least one physical copy.',
    );
  }

  if (
    inputs.some((input) =>
      CIRCULATION_LOCKED.includes(
        input.status,
      ),
    )
  ) {
    throw new CatalogError(
      'New copies must be added as available. Issue and reserve from circulation.',
    );
  }

  if (
    inputs.some(
      (input) =>
        !CATALOG_COPY_STATUSES.includes(
          input.status,
        ),
    )
  ) {
    throw new CatalogError(
      'That copy status is not available in the catalog.',
    );
  }

  const fields =
    inputs.map(sanitizeCopyInput);

  const accessionNumbers =
    fields.map(
      (field) =>
        field.accession_number,
    );

  const barcodes =
    fields
      .map(
        (field) => field.barcode,
      )
      .filter(
        (
          barcode,
        ): barcode is string =>
          Boolean(barcode),
      );

  if (
    new Set(accessionNumbers)
      .size !==
    accessionNumbers.length
  ) {
    throw new CatalogError(
      'Each copy must have a unique accession number.',
    );
  }

  if (
    new Set(barcodes).size !==
    barcodes.length
  ) {
    throw new CatalogError(
      'Each copy must have a unique barcode.',
    );
  }

  const {
    data,
    error,
  } = await supabase
    .from('book_copies')
    .insert(
      fields.map((field) => ({
        ...field,
        book_id: bookId,
      })),
    )
    .select('*');

  if (error) {
    throwCatalogError(error);
  }

  return (data ?? []) as BookCopy[];
}

export async function updateBookCopy(
  copy: BookCopy,
  input: BookCopyWriteInput,
): Promise<BookCopy> {
  if (
    CIRCULATION_LOCKED.includes(
      copy.status,
    )
  ) {
    const statusUnchanged =
      input.status === copy.status;

    const accessionUnchanged =
      input.accession_number.trim() ===
      copy.accession_number;

    if (
      !statusUnchanged ||
      !accessionUnchanged
    ) {
      throw new CatalogError(
        'Issued or reserved copies can only have circulation fields changed from Issue & Return.',
      );
    }
  } else if (
    CIRCULATION_LOCKED.includes(
      input.status,
    )
  ) {
    throw new CatalogError(
      'Use Issue & Return to mark a copy as issued or reserved.',
    );
  }

  const fields =
    sanitizeCopyInput(input);

  if (
    CIRCULATION_LOCKED.includes(
      copy.status,
    )
  ) {
    fields.status =
      copy.status;

    fields.accession_number =
      copy.accession_number;
  }

  const {
    data,
    error,
  } = await supabase
    .from('book_copies')
    .update(fields)
    .eq('id', copy.id)
    .select('*')
    .single();

  if (error) {
    throwCatalogError(error);
  }

  return data as BookCopy;
}

export async function deleteBookCopy(
  copy: BookCopy,
): Promise<void> {
  if (
    CIRCULATION_LOCKED.includes(
      copy.status,
    )
  ) {
    throw new CatalogError(
      'Issued or reserved copies cannot be deleted from the catalog.',
    );
  }

  const {
    error,
  } = await supabase
    .from('book_copies')
    .delete()
    .eq('id', copy.id);

  if (error) {
    if (
      error.code === '23503' ||
      error.message
        .toLowerCase()
        .includes('foreign key')
    ) {
      throw new CatalogError(
        'This copy cannot be deleted because it has circulation history.',
      );
    }

    throwCatalogError(error);
  }
}

export function isCirculationLocked(
  status: BookCopyStatus,
): boolean {
  return CIRCULATION_LOCKED.includes(
    status,
  );
}