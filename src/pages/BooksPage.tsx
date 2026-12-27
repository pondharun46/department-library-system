import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
  type MouseEvent as ReactMouseEvent,
} from 'react';

import {
  BookOpen,
  Copy,
  Download,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  Card,
  CardBody,
  CardHeader,
} from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { TableSkeleton } from '@/components/ui/TableSkeleton';

import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/ui/Toast';

import {
  buildCsv,
  downloadCsv,
  downloadTextFile,
  parseCsvLines,
} from '@/lib/csv';

import {
  bookAvailabilityLabel,
  bookAvailabilityTone,
  copyStatusTone,
  COPY_CONDITION_LABELS,
  COPY_STATUS_LABELS,
  formatAuthorNames,
} from '@/lib/catalog';

import {
  canManageAuthorsAndCategories,
  canManageBooks,
} from '@/lib/permissions';

  import {
  BOOK_IMPORT_HEADERS,
  BOOK_TYPES,
  COPY_CONDITIONS,
  COPY_STATUSES,
  CATALOG_COPY_STATUSES,
  createAuthor,
  createBook,
  createBookCopies,
  createBookCopy,
  createCategory,
  deleteBook,
  deleteBookCopy,
  getAuthors,
  getBooks,
  getCategories,
  importBooks,
  MAX_BOOK_IMPORT_ROWS,
  matchesAvailability,
  updateBook,
  updateBookCopy,
  validateBookImportRows,
  type BookImportContext,
  type BookImportHeader,
  type BookImportPreviewRow,
  type BookImportRowInput,
  type BulkBookImportResult,
} from '@/services/books';

// import {
//   getPendingReservationBookIds,
// } from '@/services/reservations';

import { createAuditLog } from '@/services/auditLogs';

import type {
  Author,
  BookAvailabilityFilter,
  BookCopy,
  BookCopyStatus,
  BookCopyWriteInput,
  BookListFilters,
  BookType,
  BookWithDetails,
  BookWriteInput,
  Category,
} from '@/types';

/* -------------------------------------------------------------------------- */
/* FILTERS                                                                    */
/* -------------------------------------------------------------------------- */

const initialFilters: BookListFilters = {
  query: '',
  categoryId: '',
  bookType: 'all',
  status: 'all',
  availability: 'all',
};

/* -------------------------------------------------------------------------- */
/* MAIN PAGE                                                                  */
/* -------------------------------------------------------------------------- */

export function BooksPage() {
  const { profile } = useAuth();
  const toast = useToast();

  const [allBooks, setAllBooks] = useState<BookWithDetails[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [filters, setFilters] =
    useState<BookListFilters>(initialFilters);


  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedBook, setSelectedBook] =
    useState<BookWithDetails | null>(null);

  const [editingBook, setEditingBook] =
    useState<BookWithDetails | null | 'new'>(null);

  const [editingCopy, setEditingCopy] = useState<{
    book: BookWithDetails;
    copy: BookCopy | null;
  } | null>(null);

  const [batchCopyBook, setBatchCopyBook] =
    useState<BookWithDetails | null>(null);

  const [showBulkImport, setShowBulkImport] =
    useState(false);

  const catalogScrollRef = useRef<HTMLDivElement>(null);
  const dragStartX = useRef(0);
  const dragStartScrollLeft = useRef(0);
  const dragHasDragged = useRef(false);
  const isDragging = useRef(false);

  const endDrag = (el: HTMLElement) => {
    isDragging.current = false;
    dragHasDragged.current = false;
    el.classList.remove('cursor-grabbing', 'select-none');
  };

  const handleMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }

    const target = event.target as HTMLElement | null;

    if (
      target &&
      target.closest(
        'button, a, input, select, textarea, [role="button"], [data-no-drag]',
      )
    ) {
      return;
    }

    const el = event.currentTarget as HTMLElement;

    isDragging.current = true;
    dragStartX.current = event.clientX;
    dragStartScrollLeft.current = el.scrollLeft;
    dragHasDragged.current = false;

    el.classList.remove('cursor-grab');
    el.classList.add('cursor-grabbing', 'select-none');
  };

  const canManage = Boolean(
    profile && canManageBooks(profile.role),
  );

  const canManageCatalogData = Boolean(
    profile && canManageAuthorsAndCategories(profile.role),
  );

  /* ------------------------------------------------------------------------ */
  /* LOAD CATALOG                                                             */
  /* ------------------------------------------------------------------------ */

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const [
       bookRows,
      authorRows,
      categoryRows,
    ] = await Promise.all([
      getBooks(),
      getAuthors(),
      getCategories(),
    ]);

      setAllBooks(bookRows);
      setAuthors(authorRows);
      setCategories(categoryRows);
      setSelectedBook((current) => {
        if (!current) {
          return null;
        }

        return (
          bookRows.find((book) => book.id === current.id) ??
          null
        );
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to load the catalog.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  /* ------------------------------------------------------------------------ */
  /* CATALOG SCROLL PANNING                                                   */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    const onMove = (moveEvent: MouseEvent) => {
      if (!isDragging.current) return;

      const el = catalogScrollRef.current;
      if (!el) return;

      const deltaX = moveEvent.clientX - dragStartX.current;

      if (!dragHasDragged.current && Math.abs(deltaX) <= 4) {
        return;
      }

      dragHasDragged.current = true;
      moveEvent.preventDefault();
      el.scrollLeft = dragStartScrollLeft.current - deltaX;
    };

    const onUp = () => {
      if (!isDragging.current) return;

      const el = catalogScrollRef.current;
      if (el) {
        endDrag(el);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);

    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  /* ------------------------------------------------------------------------ */
  /* FILTERED BOOKS                                                           */
  /* ------------------------------------------------------------------------ */
  const books = useMemo(() => {
    let filtered = allBooks;

    if (filters.categoryId) {
      filtered = filtered.filter((book) => book.category_id === filters.categoryId);
    }

    if (filters.bookType !== 'all') {
      filtered = filtered.filter((book) => book.book_type === filters.bookType);
    }

    if (filters.availability !== 'all') {
      filtered = filtered.filter((book) => matchesAvailability(book, filters.availability));
    }

    // Filter by query (if applicable)
    const query = filters.query.trim().toLowerCase();
    if (query) {
      filtered = filtered.filter((book) => {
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
          ...book.authors.map((author) => author.name),
          ...book.copies.flatMap((copy) => [
            copy.accession_number,
            copy.barcode,
          ]),
        ].filter((val): val is string => typeof val === 'string' && val.trim().length > 0).join(' ').toLowerCase();
        return haystack.includes(query);
      });
    }

    return filtered;
  }, [allBooks, filters]);

  const catalogRows = useMemo(() => {
    return books.flatMap((book): Array<{ book: BookWithDetails; copy: BookCopy | null }> => {
      let copies = book.copies;
      
      // Filter copies if status is not 'all'
      if (filters.status !== 'all') {
        copies = copies.filter((copy) => copy.status === filters.status);
      }

      // Filter copies based on availability if it's not 'all'
      if (filters.availability !== 'all') {
        if (filters.availability === 'available') {
          copies = copies.filter((copy) => copy.status === 'available');
        } else if (filters.availability === 'issued') {
          copies = copies.filter((copy) => copy.status === 'issued');
        } else if (filters.availability === 'unavailable') {
          copies = copies.filter((copy) => copy.status !== 'available');
        }
      }

      if (copies.length === 0 && filters.status === 'all' && filters.availability === 'all') {
        return [{ book, copy: null }];
      }

      return copies.map((copy) => ({ book, copy }));
    });
  }, [books, filters.status, filters.availability]);

  const copyRows = useMemo(() => catalogRows.filter((row) => row.copy !== null), [catalogRows]);

  /* ------------------------------------------------------------------------ */
  /* HELPERS                                                                  */
  /* ------------------------------------------------------------------------ */

  const showSuccess = (message: string) => {
    setError('');
    setNotice(message);
  };

  const copyBookId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      toast.success(`Copied ID: ${id}`);
    } catch {
      toast.error(`Failed to copy ID: ${id}`);
    }
  };

  async function handleDeleteBook(
    book: BookWithDetails,
  ) {
    if (
      !window.confirm(
        `Delete "${book.title}"? This cannot be undone.`,
      )
    ) {
      return;
    }

    try {
      setError('');

      await deleteBook(book.id);

      setSelectedBook(null);

      showSuccess(
        'Book removed from the catalog.',
      );

      await loadCatalog();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to delete this book.',
      );
    }
  }

  /* ------------------------------------------------------------------------ */
  /* EXPORT CATALOG CSV                                                       */
  /* ------------------------------------------------------------------------ */

  function handleExportCatalog() {
    if (catalogRows.length === 0) {
      return;
    }

    const filename = downloadCsv(
      'books',
      [
        'Book ID',
        'Title',
        'Subtitle',
        'Author',
        'Publisher',
        'ISBN',
        'Category',
        'Book Type',
        'Language',
        'Publication Year',
        'Edition',
        'Shelf Location',
        'Accession No.',
        'Barcode',
        'Copy Status',
        'Condition',
        'Availability',
      ],
      catalogRows.map(({ book, copy }) => [
        book.book_code,
        book.title,
        book.subtitle,
        formatAuthorNames(book),
        book.publisher,
        book.isbn,
        book.category?.name,
        book.book_type,
        book.language,
        book.publication_year,
        book.edition,
        book.shelf_location,
        copy?.accession_number,
        copy?.barcode,
        copy ? COPY_STATUS_LABELS[copy.status] : null,
        copy ? COPY_CONDITION_LABELS[copy.condition] : null,
        bookAvailabilityLabel(book),
      ]),
    );

    showSuccess(
      `Exported ${catalogRows.length} row${
        catalogRows.length === 1 ? '' : 's'
      } to CSV (${filename}).`,
    );

    void createAuditLog({
      action: 'export_csv',
      entity_type: 'book',
      entity_id: null,
      details: {
        filename,
        row_count: catalogRows.length,
        filters: { ...filters },
      },
    });
  }

  /* ------------------------------------------------------------------------ */
  /* RENDER                                                                   */
  /* ------------------------------------------------------------------------ */

  return (
    <div className="space-y-6">

      {/* PAGE HEADER */}
      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink-primary sm:text-3xl">
            Books
          </h2>

          <p className="mt-1 text-sm text-ink-secondary">
            Browse the library catalog and manage titles,
            authors, and physical copies.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowBulkImport(true)}
            >
              <Upload className="h-4 w-4" />
              Import books
            </Button>

            <Button
              type="button"
              onClick={() => setEditingBook('new')}
            >
              <Plus className="h-4 w-4" />
              Add book
            </Button>
          </div>
        )}
      </div>

      {/* MESSAGES */}
      {notice && (
        <Feedback
          tone="success"
          message={notice}
          onDismiss={() => setNotice('')}
        />
      )}

      {error && (
        <Feedback
          tone="error"
          message={error}
          onDismiss={() => setError('')}
        />
      )}

      {/* FILTERS */}
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_13rem_11rem_11rem_11rem_auto]">

            <input
              className="input"
              value={filters.query}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  query: event.target.value,
                }))
              }
              placeholder="Search ID, title, author, ISBN, copy, barcode..."
              aria-label="Search books"
            />

            <select
              className="input"
              value={filters.categoryId}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  categoryId: event.target.value,
                }))
              }
              aria-label="Filter by category"
            >
              <option value="">
                All categories
              </option>

              {categories.map((category) => (
                <option
                  key={category.id}
                  value={category.id}
                >
                  {category.name}
                </option>
              ))}
            </select>

            <select
              className="input"
              value={filters.bookType}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  bookType:
                    event.target.value as BookType | 'all',
                }))
              }
              aria-label="Filter by book type"
            >
              <option value="all">
                All types
              </option>

              {BOOK_TYPES.map((bookType) => (
                <option
                  key={bookType}
                  value={bookType}
                >
                  {bookType}
                </option>
              ))}
            </select>

            <select
              className="input"
              value={filters.status}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  status:
                    event.target.value as
                      | BookCopyStatus
                      | 'all',
                }))
              }
              aria-label="Filter by copy status"
            >
              <option value="all">
                All statuses
              </option>

              {COPY_STATUSES.map((status) => (
                <option
                  key={status}
                  value={status}
                >
                  {COPY_STATUS_LABELS[status]}
                </option>
              ))}
            </select>

            <select
              className="input"
              value={filters.availability}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  availability:
                    event.target.value as BookAvailabilityFilter,
                }))
              }
              aria-label="Filter by availability"
            >
              <option value="all">
                All availability
              </option>

              <option value="available">
                Available
              </option>

              <option value="issued">
                Issued
              </option>

              <option value="unavailable">
                Unavailable
              </option>
            </select>

            <Button
              type="button"
              variant="secondary"
              onClick={() => void loadCatalog()}
              aria-label="Refresh catalog"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>

    {/* CATALOG */}
    <Card>
      <CardHeader
      title="Catalog"
      subtitle={`${books.length} ${
        books.length === 1 ? 'title' : 'titles'
      } · ${copyRows.length} physical ${
        copyRows.length === 1
          ? 'copy'
          : 'copies'
      }`}
    action={
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={handleExportCatalog}
          disabled={loading || catalogRows.length === 0}
        >
          <Download className="h-4 w-4" />
          Export CSV
        </Button>

        <BookOpen className="h-5 w-5 text-gray-400" />
      </div>
    }
  />
      
        <CardBody className="p-0">
          {loading ? (
            <TableSkeleton rows={6} columns={11} />
          ) : catalogRows.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No books found"
              description="Try a different search or filter."
            />
          ) : (
            <div
              ref={catalogScrollRef}
              onMouseDown={handleMouseDown}
              onMouseLeave={(event) => {
                if (isDragging.current) {
                  endDrag(event.currentTarget);
                }
              }}
              className="overflow-x-auto cursor-grab"
            >
              <table className="w-full min-w-[1500px] text-left text-sm">

                <thead className="sticky top-0 z-10 border-y border-line bg-surface-workspace text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-5 py-3">
                      Book ID
                    </th>

                    <th className="px-5 py-3">
                      Title
                    </th>

                    <th className="px-5 py-3">
                      Copy No.
                    </th>

                    <th className="px-5 py-3">
                      Author
                    </th>

                    <th className="px-5 py-3">
                      Publisher
                    </th>

                    <th className="px-5 py-3">
                      ISBN
                    </th>

                    <th className="px-5 py-3">
                      Category
                    </th>

                    <th className="px-5 py-3">
                      Book Type
                    </th>

                    <th className="px-5 py-3">
                      Language
                    </th>

                    <th className="px-5 py-3">
                      Status
                    </th>

                    <th className="px-5 py-3">
                      Availability
                    </th>

                    <th className="px-5 py-3 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line bg-surface-elevated">

                  {catalogRows.map(
                    ({ book, copy }) => (
                      <tr
                        key={`${book.id}-${copy?.id ?? 'no-copy'}`}
                        className="group transition-surface hover:bg-surface-card"
                      >

                        <td className="tabular-data px-5 py-4 font-mono text-xs text-ink-secondary">
                          {book.book_code}
                        </td>

                        <td className="px-5 py-4">
                          <p className="font-medium text-brand-primary">
                            {book.title}
                          </p>
                        </td>

                        <td className="tabular-data px-5 py-4 text-ink-secondary">
                          {copy?.accession_number ??
                            'No physical copy'}
                        </td>

                        <td className="px-5 py-4 text-ink-muted">
                          {formatAuthorNames(book)}
                        </td>

                        <td className="px-5 py-4 text-ink-muted">
                          {book.publisher ?? '—'}
                        </td>

                        <td className="tabular-data px-5 py-4 text-ink-muted">
                          {book.isbn ?? '—'}
                        </td>

                        <td className="tabular-data px-5 py-4 text-ink-muted">
                          {book.category?.name ??
                            'Uncategorized'}
                        </td>

                        <td className="px-5 py-4 text-ink-muted">
                          {book.book_type}
                        </td>

                        <td className="tabular-data px-5 py-4 text-ink-muted">
                          {book.language}
                        </td>

                        <td className="px-5 py-4">
                          {copy ? (
                            <Badge
                              tone={copyStatusTone(
                                copy.status,
                              )}
                            >
                              {
                                COPY_STATUS_LABELS[
                                  copy.status
                                ]
                              }
                            </Badge>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <Badge
                            tone={bookAvailabilityTone(
                              book,
                            )}
                          >
                            {bookAvailabilityLabel(
                              book,
                            )}
                          </Badge>
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-1 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity duration-150">

                            <IconButton
                              label="View book"
                              title="View"
                              onClick={() => {
                                setSelectedBook(book);
                              }}
                            >
                              <Eye className="h-4 w-4" />
                            </IconButton>

                            {canManage && (
                              <>
                                <IconButton
                                  label="Edit book"
                                  title="Edit"
                                  onClick={() => {
                                    setEditingBook(book);
                                  }}
                                >
                                  <Pencil className="h-4 w-4" />
                                </IconButton>

                                <IconButton
                                  label="Delete book"
                                  title="Delete"
                                  onClick={() => {
                                    void handleDeleteBook(book);
                                  }}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </IconButton>

                                <IconButton
                                  label="Copy ID"
                                  title="Copy ID"
                                  onClick={() => {
                                    void copyBookId(book.book_code);
                                  }}
                                >
                                  <Copy className="h-4 w-4" />
                                </IconButton>

                                {copy && (
                                  <IconButton
                                    label="Edit copy"
                                    title="Edit copy"
                                    onClick={() => {
                                      setEditingCopy({
                                        book,
                                        copy,
                                      });
                                    }}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </IconButton>
                                )}
                              </>
                            )}

                          </div>
                        </td>

                      </tr>
                    ),
                  )}

                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* BULK BOOK IMPORT */}
      {showBulkImport && (
        <BulkBookImporter
          authors={authors}
          categories={categories}
          existingIsbns={allBooks.map((book) => book.isbn)}
          onClose={() => setShowBulkImport(false)}
          onImported={async (result) => {
            setShowBulkImport(false);

            showSuccess(
              result.createdCount === 1
                ? '1 book imported to the catalog.'
                : `${result.createdCount} books imported to the catalog.${result.failureCount > 0 ? ` ${result.failureCount} row(s) failed — see the import result.` : ''}`,
            );

            await loadCatalog();
          }}
        />
      )}

      {/* BOOK EDITOR */}
      {editingBook && (
        <BookEditor
          book={
            editingBook === 'new'
              ? null
              : editingBook
          }
          authors={authors}
          categories={categories}
          canManageCatalogData={
            canManageCatalogData
          }
          onClose={() =>
            setEditingBook(null)
          }
          onSave={async (input) => {
            const saved =
              editingBook === 'new'
                ? await createBook(input)
                : await updateBook(
                    editingBook.id,
                    input,
                  );

            setEditingBook(null);

            showSuccess(
              editingBook === 'new'
                ? 'Book added to the catalog.'
                : 'Book details saved.',
            );

            await loadCatalog();

            setSelectedBook(saved);
          }}
          onCreateAuthor={async (name) => {
            const author =
              await createAuthor(name);

            await loadCatalog();

            return author;
          }}
          onCreateCategory={async (name) => {
            const category =
              await createCategory(name);

            await loadCatalog();

            return category;
          }}
        />
      )}

      {/* BOOK DETAILS */}
      {selectedBook && (
        <BookDetails
          book={selectedBook}
          canManage={canManage}
          onClose={() =>
            setSelectedBook(null)
          }
          onEdit={() =>
            setEditingBook(selectedBook)
          }
          onAddCopy={() =>
            setBatchCopyBook(selectedBook)
          }
          onEditCopy={(copy) =>
            setEditingCopy({
              book: selectedBook,
              copy,
            })
          }
          onDeleteCopy={async (copy) => {
            if (
              !window.confirm(
                `Delete copy ${copy.accession_number}?`,
              )
            ) {
              return;
            }

            try {
              await deleteBookCopy(copy);

              showSuccess(
                'Copy removed.',
              );

              await loadCatalog();
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : 'Unable to delete the copy.',
              );
            }
          }}
        />
      )}

      {/* SINGLE COPY EDITOR */}
      {editingCopy && (
        <CopyEditor
          copy={editingCopy.copy}
          onClose={() =>
            setEditingCopy(null)
          }
          onSave={async (input) => {
            if (editingCopy.copy) {
              await updateBookCopy(
                editingCopy.copy,
                input,
              );
            } else {
              await createBookCopy(
                editingCopy.book.id,
                input,
              );
            }

            setEditingCopy(null);

            showSuccess(
              editingCopy.copy
                ? 'Copy updated.'
                : 'Copy added.',
            );

            await loadCatalog();
          }}
        />
      )}

      {/* BATCH COPY EDITOR */}
      {batchCopyBook && (
        <BatchCopyEditor
          book={batchCopyBook}
          onClose={() =>
            setBatchCopyBook(null)
          }
          onSave={async (inputs) => {
            await createBookCopies(
              batchCopyBook.id,
              inputs,
            );

            setBatchCopyBook(null);

            showSuccess(
              'Copies added.',
            );

            await loadCatalog();
          }}
        />
      )}

    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* FEEDBACK                                                                   */
/* -------------------------------------------------------------------------- */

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

/* -------------------------------------------------------------------------- */
/* ICON BUTTON                                                                */
/* -------------------------------------------------------------------------- */

function IconButton({
  label,
  title,
  onClick,
  children,
}: {
  label: string;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onClick}
      aria-label={label}
      title={title}
    >
      {children}
    </Button>
  );
}

/* -------------------------------------------------------------------------- */
/* MODAL                                                                      */
/* -------------------------------------------------------------------------- */

function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-primary-950/40 p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="mx-auto w-full max-w-3xl rounded-xl bg-white shadow-xl">

        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">

          <h3 className="font-serif text-xl font-semibold text-primary-900">
            {title}
          </h3>

          <button
            type="button"
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>

        </div>

        {children}

      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* STABLE FIELD COMPONENT                                                     */
/*                                                                            */
/* IMPORTANT: THIS MUST STAY OUTSIDE BOOKEDITOR.                             */
/* Otherwise the input loses focus every time state changes.                 */
/* -------------------------------------------------------------------------- */

function Field({
  label,
  children,
  required = false,
}: {
  label: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block text-sm font-medium text-gray-700">
      <span className="mb-1.5 block">
        {label}

        {required && (
          <span className="ml-1 text-red-600">
            *
          </span>
        )}
      </span>

      {children}
    </label>
  );
}

/* -------------------------------------------------------------------------- */
/* DETAIL                                                                     */
/* -------------------------------------------------------------------------- */

function Detail({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase text-gray-400">
        {label}
      </p>

      <p className="mt-1 text-gray-700">
        {value}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* BOOK EDITOR                                                                */
/* -------------------------------------------------------------------------- */

function BookEditor({
  book,
  authors,
  categories,
  canManageCatalogData,
  onClose,
  onSave,
  onCreateAuthor,
  onCreateCategory,
}: {
  book: BookWithDetails | null;
  authors: Author[];
  categories: Category[];
  canManageCatalogData: boolean;
  onClose: () => void;
  onSave: (
    input: BookWriteInput,
  ) => Promise<void>;
  onCreateAuthor: (
    name: string,
  ) => Promise<Author>;
  onCreateCategory: (
    name: string,
  ) => Promise<Category>;
}) {
  const [saving, setSaving] =
    useState(false);

  const [formError, setFormError] =
    useState('');


  const [authorIds, setAuthorIds] =
    useState<string[]>(
      book?.authors.map(
        (author) => author.id,
      ) ?? [],
    );

  const [newAuthor, setNewAuthor] =
    useState('');

  const [newCategory, setNewCategory] =
    useState('');

  const [fields, setFields] =
    useState({
      title: book?.title ?? '',
      isbn: book?.isbn ?? '',
      subtitle: book?.subtitle ?? '',
      publisher: book?.publisher ?? '',
      book_type:
        book?.book_type ??
        ('' as BookType | ''),
      publication_year:
        book?.publication_year?.toString() ??
        '',
      edition: book?.edition ?? '',
      language:
        book?.language ?? '',
      pages:
        book?.pages?.toString() ?? '',
      category_id:
        book?.category_id ?? '',
      shelf_location:
        book?.shelf_location ?? '',
      cover_url:
        book?.cover_url ?? '',
      description:
        book?.description ?? '',
    });

  /* ------------------------------------------------------------------------ */
  /* FIELD UPDATE                                                             */
  /* ------------------------------------------------------------------------ */

  const setField = <K extends keyof typeof fields>(
    name: K,
    value: typeof fields[K],
  ) => {
    setFields((current) => ({
      ...current,
      [name]: value,
    }));
  };

  /* ------------------------------------------------------------------------ */
  /* SUBMIT                                                                   */
  /* ------------------------------------------------------------------------ */

  async function submit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const title = fields.title.trim();


    if (!title) {
      setFormError('Book title is required.');
      return;
    }


    setSaving(true);
    setFormError('');

    try {
      await onSave({
        ...fields,

        title,

        isbn:
          fields.isbn.trim() || '',

        subtitle:
          fields.subtitle.trim() || '',

        publisher:
          fields.publisher.trim() || '',

        edition:
          fields.edition.trim() || '',

        language:
          fields.language.trim(),

        shelf_location:
          fields.shelf_location.trim() || '',

        cover_url:
          fields.cover_url.trim() || '',

        description:
          fields.description.trim() || '',

        book_type:
          fields.book_type || undefined,

        publication_year:
          fields.publication_year
            ? Number(
                fields.publication_year,
              )
            : null,

        pages:
          fields.pages
            ? Number(fields.pages)
            : null,

        category_id:
          fields.category_id || null,

        authorIds,
      });
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to save the book.',
      );
    } finally {
      setSaving(false);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* AUTHOR                                                                    */
  /* ------------------------------------------------------------------------ */

  async function addAuthor() {
    const name = newAuthor.trim();

    if (!name) {
      return;
    }

    try {
      const author =
        await onCreateAuthor(name);

      setAuthorIds((ids) =>
        ids.includes(author.id)
          ? ids
          : [...ids, author.id],
      );

      setNewAuthor('');
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to create author.',
      );
    }
  }

  /* ------------------------------------------------------------------------ */
  /* CATEGORY                                                                  */
  /* ------------------------------------------------------------------------ */

  async function addCategory() {
    const name = newCategory.trim();

    if (!name) {
      return;
    }

    try {
      const category =
        await onCreateCategory(name);

      setField(
        'category_id',
        category.id,
      );

      setNewCategory('');
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to create category.',
      );
    }
  }

  /* ------------------------------------------------------------------------ */
  /* FORM                                                                      */
  /* ------------------------------------------------------------------------ */

  return (
    <Modal
      title={
        book
          ? 'Edit book'
          : 'Add book'
      }
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          void submit(event)
        }
        className="space-y-5 p-5"
      >

        <p className="text-sm text-gray-500">
          Fields marked with *
          are required.
        </p>

        {formError && (
          <Feedback
            tone="error"
            message={formError}
            onDismiss={() =>
              setFormError('')
            }
          />
        )}


        {/* BOOK ID */}
        <Field label="Book ID">
          <input
            className="input bg-gray-50 font-mono uppercase text-gray-600"
            value={book?.book_code ?? 'Generated automatically'}
            readOnly
            aria-readonly="true"
          />
          <p className="mt-1 text-xs text-gray-500">
            {book
              ? 'Book ID is assigned by the system and cannot be changed.'
              : 'Book ID will be generated automatically starting from CB0001.'}
          </p>
        </Field>

        {/* BASIC DETAILS */}
        <div className="grid gap-4 sm:grid-cols-2">

          <Field
            label="Title"
            required
          >
            <input
              className="input"
              name="title"
              required
              autoFocus
              autoComplete="off"
              value={fields.title}
              onChange={(event) =>
                setField(
                  'title',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="ISBN">
            <input
              className="input"
              name="isbn"
              autoComplete="off"
              value={fields.isbn}
              onChange={(event) =>
                setField(
                  'isbn',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Subtitle">
            <input
              className="input"
              name="subtitle"
              value={fields.subtitle}
              onChange={(event) =>
                setField(
                  'subtitle',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Publisher">
            <input
              className="input"
              name="publisher"
              value={fields.publisher}
              onChange={(event) =>
                setField(
                  'publisher',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Publication year">
            <input
              className="input"
              name="publication_year"
              type="number"
              min="1000"
              max="3000"
              value={
                fields.publication_year
              }
              onChange={(event) =>
                setField(
                  'publication_year',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Edition">
            <input
              className="input"
              name="edition"
              value={fields.edition}
              onChange={(event) =>
                setField(
                  'edition',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Language">
            <input
              className="input"
              name="language"
              value={fields.language}
              onChange={(event) =>
                setField(
                  'language',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Pages">
            <input
              className="input"
              name="pages"
              type="number"
              min="1"
              value={fields.pages}
              onChange={(event) =>
                setField(
                  'pages',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Shelf location">
            <input
              className="input"
              name="shelf_location"
              value={
                fields.shelf_location
              }
              onChange={(event) =>
                setField(
                  'shelf_location',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Cover URL">
            <input
              className="input"
              name="cover_url"
              type="url"
              value={fields.cover_url}
              onChange={(event) =>
                setField(
                  'cover_url',
                  event.target.value,
                )
              }
            />
          </Field>

          {/* BOOK TYPE */}
          <Field label="Book Type">
            <select
              className="input"
              name="book_type"
              value={fields.book_type}
              onChange={(event) =>
                setField(
                  'book_type',
                  event.target.value as BookType,
                )
              }
            >
              <option value="">
                Select book type
              </option>

              {BOOK_TYPES.map(
                (bookType) => (
                  <option
                    key={bookType}
                    value={bookType}
                  >
                    {bookType}
                  </option>
                ),
              )}
            </select>
          </Field>

        </div>

        {/* CATEGORY */}
        <Field label="Category">
          <select
            className="input"
            value={fields.category_id}
            onChange={(event) =>
              setField(
                'category_id',
                event.target.value,
              )
            }
          >
            <option value="">
              Uncategorized
            </option>

            {categories.map(
              (category) => (
                <option
                  key={category.id}
                  value={category.id}
                >
                  {category.name}
                </option>
              ),
            )}
          </select>
        </Field>

        {canManageCatalogData && (
          <div className="flex gap-2">
            <input
              className="input"
              value={newCategory}
              onChange={(event) =>
                setNewCategory(
                  event.target.value,
                )
              }
              placeholder="New category name"
            />

            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                void addCategory()
              }
            >
              Create category
            </Button>
          </div>
        )}

        {/* AUTHORS */}
        <Field label="Authors">
          <div className="max-h-36 space-y-2 overflow-y-auto rounded-lg border border-gray-200 p-3">

            {authors.length === 0 ? (
              <p className="text-sm text-gray-500">
                No authors yet.
              </p>
            ) : (
              authors.map((author) => (
                <label
                  key={author.id}
                  className="flex items-center gap-2 text-sm text-gray-700"
                >
                  <input
                    type="checkbox"
                    checked={authorIds.includes(
                      author.id,
                    )}
                    onChange={() =>
                      setAuthorIds(
                        (ids) =>
                          ids.includes(
                            author.id,
                          )
                            ? ids.filter(
                                (id) =>
                                  id !==
                                  author.id,
                              )
                            : [
                                ...ids,
                                author.id,
                              ],
                      )
                    }
                  />

                  {author.name}
                </label>
              ))
            )}

          </div>
        </Field>

        {canManageCatalogData && (
          <div className="flex gap-2">
            <input
              className="input"
              value={newAuthor}
              onChange={(event) =>
                setNewAuthor(
                  event.target.value,
                )
              }
              placeholder="New author name"
            />

            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                void addAuthor()
              }
            >
              Create author
            </Button>
          </div>
        )}

        {/* DESCRIPTION */}
        <Field label="Description">
          <textarea
            className="input min-h-24"
            value={fields.description}
            onChange={(event) =>
              setField(
                'description',
                event.target.value,
              )
            }
          />
        </Field>

        {/* ACTIONS */}
        <div className="flex justify-end gap-3">

          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
          >
            Cancel
          </Button>

          <Button
            type="submit"
            loading={saving}
          >
            {book
              ? 'Save changes'
              : 'Create book'}
          </Button>

        </div>

      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* BOOK DETAILS                                                               */
/* -------------------------------------------------------------------------- */

function BookDetails({
  book,
  canManage,
  onClose,
  onEdit,
  onAddCopy,
  onEditCopy,
  onDeleteCopy,
}: {
  book: BookWithDetails;
  canManage: boolean;
  onClose: () => void;
  onEdit: () => void;
  onAddCopy: () => void;
  onEditCopy: (copy: BookCopy) => void;
  onDeleteCopy: (
    copy: BookCopy,
  ) => Promise<void>;
}) {
  return (
    <Modal
      title={book.title}
      onClose={onClose}
    >
      <div className="space-y-5 p-5">

        <div className="grid gap-4 text-sm sm:grid-cols-2">

          <Detail
            label="Book ID"
            value={book.book_code}
          />

          <Detail
            label="ISBN"
            value={book.isbn ?? '—'}
          />

          <Detail
            label="Publisher"
            value={book.publisher ?? '—'}
          />

          <Detail
            label="Book Type"
            value={book.book_type}
          />

          <Detail
            label="Publication year"
            value={
              book.publication_year?.toString() ??
              '—'
            }
          />

          <Detail
            label="Category"
            value={
              book.category?.name ??
              'Uncategorized'
            }
          />

          <Detail
            label="Authors"
            value={formatAuthorNames(book)}
          />

          <Detail
            label="Shelf location"
            value={
              book.shelf_location ?? '—'
            }
          />

          <Detail
            label="Copies"
            value={`${book.copyCounts.total} total · ${book.copyCounts.available} available`}
          />

          <Detail
            label="Language / pages"
            value={`${book.language}${
              book.pages
                ? ` · ${book.pages} pages`
                : ''
            }`}
          />

        </div>

        {book.description && (
          <div>
            <p className="text-xs font-medium uppercase text-gray-400">
              Description
            </p>

            <p className="mt-1 text-sm text-gray-700">
              {book.description}
            </p>
          </div>
        )}

        {/* COPIES HEADER */}
        <div className="flex items-center justify-between">

          <div>
            <h4 className="font-medium text-primary-900">
              Physical copies
            </h4>

            <p className="text-sm text-gray-500">
              Accession, barcode,
              condition, and availability.
            </p>
          </div>

          {canManage && (
            <Button
              type="button"
              size="sm"
              onClick={onAddCopy}
            >
              <Plus className="h-4 w-4" />
              Add copies
            </Button>
          )}

        </div>

        {/* COPIES */}
        {book.copies.length === 0 ? (
          <EmptyState
            title="No physical copies"
            description="Add a copy to make this title available for circulation."
          />
        ) : (
          <div className="divide-y rounded-lg border border-gray-200">

            {book.copies.map(
              (copy) => (
                <div
                  key={copy.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm"
                >

                  <div>
                    <p className="font-medium text-primary-900">
                      {copy.accession_number}
                    </p>

                    <p className="text-xs text-gray-500">
                      {copy.barcode
                        ? `Barcode: ${copy.barcode}`
                        : 'No barcode'}

                      {' · '}

                      {
                        COPY_CONDITION_LABELS[
                          copy.condition
                        ]
                      }

                      {copy.location
                        ? ` · ${copy.location}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">

                    <Badge
                      tone={copyStatusTone(
                        copy.status,
                      )}
                    >
                      {
                        COPY_STATUS_LABELS[
                          copy.status
                        ]
                      }
                    </Badge>

                    {canManage && (
                      <>
                        <IconButton
                          label="Edit copy"
                          onClick={() =>
                            onEditCopy(copy)
                          }
                        >
                          <Pencil className="h-4 w-4" />
                        </IconButton>

                        <IconButton
                          label="Delete copy"
                          onClick={() =>
                            void onDeleteCopy(
                              copy,
                            )
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </IconButton>
                      </>
                    )}

                  </div>

                </div>
              ),
            )}

          </div>
        )}

        {/* DETAILS ACTIONS */}
        <div className="flex justify-end gap-3">

          {canManage && (
            <Button
              type="button"
              variant="secondary"
              onClick={onEdit}
            >
              Edit book
            </Button>
          )}

          <Button
            type="button"
            onClick={onClose}
          >
            Close
          </Button>

        </div>

      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* COPY EDITOR                                                                */
/* -------------------------------------------------------------------------- */

function CopyEditor({
  copy,
  onClose,
  onSave,
}: {
  copy: BookCopy | null;
  onClose: () => void;
  onSave: (
    input: BookCopyWriteInput,
  ) => Promise<void>;
}) {
  const locked =
    copy?.status === 'issued' ||
    copy?.status === 'reserved';

  const [saving, setSaving] =
    useState(false);

  const [formError, setFormError] =
    useState('');


  const [fields, setFields] =
    useState({
      accession_number:
        copy?.accession_number ?? '',
      barcode:
        copy?.barcode ?? '',
      status:
        (copy?.status ??
          'available') as BookCopyStatus,
      condition:
        copy?.condition ?? 'good',
      location:
        copy?.location ?? '',
      acquired_date:
        copy?.acquired_date ?? '',
      replacement_price:
        copy?.replacement_price != null ? String(copy.replacement_price) : '',
    });

  const setField = <
    K extends keyof typeof fields
  >(
    name: K,
    value: typeof fields[K],
  ) => {
    setFields((current) => ({
      ...current,
      [name]: value,
    }));
  };

  async function submit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!fields.accession_number.trim()) {
      setFormError(
        'Accession number is required.',
      );
      return;
    }

    const priceStr = fields.replacement_price.trim();
    if (priceStr !== '') {
      const price = Number(priceStr);
      if (!Number.isFinite(price) || price < 0) {
        setFormError(
          'Replacement price must be zero or greater.',
        );
        return;
      }
    }

    setSaving(true);
    setFormError('');

    try {
      await onSave({
        ...fields,
        accession_number:
          fields.accession_number.trim(),
        barcode:
          fields.barcode.trim(),
        location:
          fields.location.trim(),
        replacement_price:
          priceStr === '' ? 0 : Number(priceStr),
      });
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to save copy.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={
        copy
          ? 'Edit copy'
          : 'Add physical copy'
      }
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          void submit(event)
        }
        className="space-y-4 p-5"
      >

        {formError && (
          <Feedback
            tone="error"
            message={formError}
            onDismiss={() =>
              setFormError('')
            }
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">

          <Field
            label="Accession number"
            required
          >
            <input
              className="input"
              required
              disabled={locked}
              autoFocus
              value={
                fields.accession_number
              }
              onChange={(event) =>
                setField(
                  'accession_number',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Barcode">
            <input
              className="input"
              value={fields.barcode}
              onChange={(event) =>
                setField(
                  'barcode',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Status">
            <select
              className="input"
              disabled={locked}
              value={fields.status}
              onChange={(event) =>
                setField(
                  'status',
                  event.target.value as BookCopyStatus,
                )
              }
            >
              {CATALOG_COPY_STATUSES.map(
                (status) => (
                  <option
                    key={status}
                    value={status}
                  >
                    {
                      COPY_STATUS_LABELS[
                        status
                      ]
                    }
                  </option>
                ),
              )}

              {locked &&
                copy && (
                  <option
                    value={copy.status}
                  >
                    {
                      COPY_STATUS_LABELS[
                        copy.status
                      ]
                    }
                  </option>
                )}
            </select>
          </Field>

          <Field label="Condition">
            <select
              className="input"
              value={fields.condition}
              onChange={(event) =>
                setField(
                  'condition',
                  event.target.value as typeof fields.condition,
                )
              }
            >
              {COPY_CONDITIONS.map(
                (condition) => (
                  <option
                    key={condition}
                    value={condition}
                  >
                    {
                      COPY_CONDITION_LABELS[
                        condition
                      ]
                    }
                  </option>
                ),
              )}
            </select>
          </Field>

          <Field label="Replacement price">
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={fields.replacement_price}
              onChange={(event) =>
                setField(
                  'replacement_price',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Location">
            <input
              className="input"
              value={fields.location}
              onChange={(event) =>
                setField(
                  'location',
                  event.target.value,
                )
              }
            />
          </Field>

          <Field label="Acquired date">
            <input
              className="input"
              type="date"
              value={
                fields.acquired_date
              }
              onChange={(event) =>
                setField(
                  'acquired_date',
                  event.target.value,
                )
              }
            />
          </Field>

        </div>

        {locked && (
          <p className="text-sm text-warning-700">
            Issued and reserved copies
            cannot have their accession
            number or status changed.
          </p>
        )}

        <div className="flex justify-end gap-3">

          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
          >
            Cancel
          </Button>

          <Button
            type="submit"
            loading={saving}
          >
            {copy
              ? 'Save copy'
              : 'Add copy'}
          </Button>

        </div>

      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* BATCH COPY EDITOR                                                          */
/* -------------------------------------------------------------------------- */

function BatchCopyEditor({
  book,
  onClose,
  onSave,
}: {
  book: BookWithDetails;
  onClose: () => void;
  onSave: (
    inputs: BookCopyWriteInput[],
  ) => Promise<void>;
}) {
  type CopyForm = Omit<BookCopyWriteInput, 'replacement_price'> & { replacement_price: string };

  const emptyCopy =
    (): CopyForm => ({
      accession_number: '',
      barcode: '',
      status: 'available',
      condition: 'good',
      location:
        book.shelf_location ?? '',
      acquired_date:
        new Date()
          .toISOString()
          .slice(0, 10),
      replacement_price: '',
    });

  const [copies, setCopies] =
    useState<CopyForm[]>([
      emptyCopy(),
    ]);

  const [saving, setSaving] =
    useState(false);

  const [formError, setFormError] =
    useState('');


  const updateCopy = <
    K extends keyof CopyForm
  >(
    index: number,
    field: K,
    value: CopyForm[K],
  ) => {
    setCopies((current) =>
      current.map(
        (copy, copyIndex) =>
          copyIndex === index
            ? {
                ...copy,
                [field]: value,
              }
            : copy,
      ),
    );
  };

  async function submit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const invalid =
      copies.some(
        (copy) =>
          !copy.accession_number.trim(),
      );

    if (invalid) {
      setFormError(
        'Every copy must have an accession number.',
      );
      return;
    }
    
    // Validate replacement price
    const invalidPrice = copies.some(copy => {
        const priceStr = copy.replacement_price.trim();
        if (priceStr === '') return false;
        const price = Number(priceStr);
        return !Number.isFinite(price) || price < 0;
    });

    if (invalidPrice) {
        setFormError('Replacement price must be zero or greater.');
        return;
    }

    setSaving(true);
    setFormError('');

    try {
      const inputs: BookCopyWriteInput[] = copies.map(copy => {
          const priceStr = copy.replacement_price.trim();
          return {
              ...copy,
              replacement_price: priceStr === '' ? 0 : Number(priceStr)
          };
      });
      await onSave(inputs);
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to add copies.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={`Add copies: ${book.title}`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          void submit(event)
        }
        className="space-y-4 p-5"
      >

        <p className="text-sm text-gray-500">
          Each physical copy needs its
          own accession number.
          Duplicate accession numbers
          and barcodes are rejected.
        </p>

        {formError && (
          <Feedback
            tone="error"
            message={formError}
            onDismiss={() =>
              setFormError('')
            }
          />
        )}

        {copies.map(
          (copy, index) => (
            <div
              key={index}
              className="grid gap-3 rounded-lg border border-gray-200 p-3 sm:grid-cols-2"
            >

              <Field
                label={`Copy ${
                  index + 1
                } accession`}
                required
              >
                <input
                  className="input"
                  required
                  autoFocus={
                    index === 0
                  }
                  value={
                    copy.accession_number
                  }
                  onChange={(event) =>
                    updateCopy(
                      index,
                      'accession_number',
                      event.target.value,
                    )
                  }
                />
              </Field>

              <Field label="Barcode">
                <input
                  className="input"
                  value={
                    copy.barcode ?? ''
                  }
                  onChange={(event) =>
                    updateCopy(
                      index,
                      'barcode',
                      event.target.value,
                    )
                  }
                />
              </Field>

              <Field label="Status">
                <select
                  className="input"
                  value={copy.status}
                  onChange={(event) =>
                    updateCopy(
                      index,
                      'status',
                      event.target.value as BookCopyStatus,
                    )
                  }
                >
                  {CATALOG_COPY_STATUSES.map(
                    (status) => (
                      <option
                        key={status}
                        value={status}
                      >
                        {
                          COPY_STATUS_LABELS[
                            status
                          ]
                        }
                      </option>
                    ),
                  )}
                </select>
              </Field>

              <Field label="Condition">
                <select
                  className="input"
                  value={copy.condition}
                  onChange={(event) =>
                    updateCopy(
                      index,
                      'condition',
                      event.target.value as BookCopyWriteInput['condition'],
                    )
                  }
                >
                  {COPY_CONDITIONS.map(
                    (condition) => (
                      <option
                        key={condition}
                        value={condition}
                      >
                        {
                          COPY_CONDITION_LABELS[
                            condition
                          ]
                        }
                      </option>
                    ),
                  )}
                </select>
              </Field>

              <Field label="Replacement price">
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={copy.replacement_price}
                  onChange={(event) =>
                    updateCopy(
                      index,
                      'replacement_price',
                      event.target.value,
                    )
                  }
                />
              </Field>

              <Field label="Location">
                <input
                  className="input"
                  value={
                    copy.location ?? ''
                  }
                  onChange={(event) =>
                    updateCopy(
                      index,
                      'location',
                      event.target.value,
                    )
                  }
                />
              </Field>

              <Field label="Acquired date">
                <input
                  className="input"
                  type="date"
                  value={
                    copy.acquired_date ?? ''
                  }
                  onChange={(event) =>
                    updateCopy(
                      index,
                      'acquired_date',
                      event.target.value,
                    )
                  }
                />
              </Field>

              {copies.length > 1 && (
                <div className="flex justify-end sm:col-span-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setCopies(
                        (current) =>
                          current.filter(
                            (_, copyIndex) =>
                              copyIndex !==
                              index,
                          ),
                      )
                    }
                  >
                    Remove copy
                  </Button>
                </div>
              )}

            </div>
          ),
        )}

        <div className="flex flex-wrap justify-between gap-3">

          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setCopies((current) => [
                ...current,
                emptyCopy(),
              ])
            }
          >
            <Plus className="h-4 w-4" />
            Add another copy
          </Button>

          <div className="flex gap-3">

            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
            >
              Cancel
            </Button>

            <Button
              type="submit"
              loading={saving}
            >
              Add {copies.length}{' '}
              {copies.length === 1
                ? 'copy'
                : 'copies'}
            </Button>

          </div>

        </div>

      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* BULK BOOK IMPORT                                                           */
/* -------------------------------------------------------------------------- */

const BOOK_IMPORT_MAX_FILE_BYTES = 2 * 1024 * 1024;

function parseBookImportCsv(
  csvText: string,
): BookImportRowInput[] {
  const lines = parseCsvLines(csvText);

  if (lines.length === 0) {
    return [];
  }

  const headers = lines[0].map((header) => header.trim());

  const normalizedHeaders = headers.map(
    (header) => header.toLowerCase(),
  );

  const titleIndex = normalizedHeaders.indexOf('title');

  if (titleIndex === -1) {
    throw new Error('Missing required CSV column: title');
  }

  const headerIndexes = new Map<BookImportHeader, number>();

  for (const header of BOOK_IMPORT_HEADERS) {
    const index = normalizedHeaders.indexOf(header);

    if (index !== -1) {
      headerIndexes.set(header, index);
    }
  }

  return lines
    .slice(1)
    .filter((columns) =>
      columns.some((value) => value.trim() !== ''),
    )
    .map((columns) => {
      const row: BookImportRowInput = {};

      for (const [header, index] of headerIndexes) {
        row[header] = columns[index]?.trim() ?? '';
      }

      return row;
    });
}

function downloadBookImportTemplate(): void {
  const exampleRow: Record<BookImportHeader, string> = {
    title: 'Introduction to Algorithms',
    isbn: '9780262033848',
    subtitle: '',
    publisher: 'MIT Press',
    publication_year: '2009',
    edition: '3rd',
    language: 'English',
    pages: '1312',
    book_type: 'Textbook',
    category: 'Computer Science',
    authors: 'Thomas H. Cormen; Charles E. Leiserson',
    shelf_location: 'QA76',
    cover_url: '',
    description: '',
    accession_number: '',
    copy_status: '',
    copy_no: '',
  };

  const headers = [...BOOK_IMPORT_HEADERS];

  const content = buildCsv(headers, [
    headers.map((header) => exampleRow[header]),
  ]);

  downloadTextFile('book-import-template.csv', content);
}

function BulkBookImporter({
  authors,
  categories,
  existingIsbns,
  onClose,
  onImported,
}: {
  authors: Author[];
  categories: Category[];
  existingIsbns: Array<string | null>;
  onClose: () => void;
  onImported: (
    result: BulkBookImportResult,
  ) => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rows, setRows] =
    useState<BookImportRowInput[]>([]);
  const [previewRows, setPreviewRows] =
    useState<BookImportPreviewRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [formError, setFormError] = useState('');
  const [importing, setImporting] = useState(false);
  const [result, setResult] =
    useState<BulkBookImportResult | null>(null);

  const invalidCount = previewRows.filter(
    (row) => row.errors.length > 0,
  ).length;

  const newCategoryCount = previewRows.filter(
    (row) => row.categoryIsNew,
  ).length;

  const newAuthorCount = new Set(
    previewRows.flatMap((row) => row.newAuthorNames),
  ).size;

  const importContext: BookImportContext = {
    categories,
    authors,
    existingIsbns,
  };

  async function handleFileChange(
    event: ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = '';

    setFormError('');
    setResult(null);

    if (!file) {
      return;
    }

    if (!/\.csv$/i.test(file.name)) {
      setFormError(
        'Please upload a CSV file. Excel import is not supported.',
      );
      return;
    }

    if (file.size > BOOK_IMPORT_MAX_FILE_BYTES) {
      setFormError(
        'The CSV file is too large. Please keep it under 2 MB.',
      );
      return;
    }

    try {
      const text = await file.text();

      const parsedRows = parseBookImportCsv(text);

      if (parsedRows.length === 0) {
        setRows([]);
        setPreviewRows([]);
        setFileName('');
        setFormError(
          'The CSV file does not contain any book rows.',
        );
        return;
      }

      if (parsedRows.length > MAX_BOOK_IMPORT_ROWS) {
        setRows([]);
        setPreviewRows([]);
        setFileName('');
        setFormError(
          `The CSV contains ${parsedRows.length} rows. Please import at most ${MAX_BOOK_IMPORT_ROWS} books at a time.`,
        );
        return;
      }

      setRows(parsedRows);
      setPreviewRows(
        validateBookImportRows(parsedRows, importContext),
      );
      setFileName(file.name);
    } catch (cause) {
      setRows([]);
      setPreviewRows([]);
      setFileName('');
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to read the CSV file.',
      );
    }
  }

  async function handleImport(): Promise<void> {
    if (rows.length === 0 || invalidCount > 0) {
      return;
    }

    const confirmed = window.confirm(
      `Import ${rows.length} ${rows.length === 1 ? 'book' : 'books'} to the catalog?`,
    );

    if (!confirmed) {
      return;
    }

    setImporting(true);
    setFormError('');

    try {
      const importResult = await importBooks(
        rows,
        importContext,
      );

      setResult(importResult);
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : 'Unable to import books.',
      );
    } finally {
      setImporting(false);
    }
  }

  if (result) {
    return (
      <Modal
        title="Bulk book import"
        onClose={importing ? () => undefined : onClose}
      >
        <div className="space-y-5 p-5">
          <Feedback
            tone={result.failureCount > 0 ? 'error' : 'success'}
            message={`${result.createdCount} of ${result.totalRows} books imported.${result.failureCount > 0 ? ` ${result.failureCount} row(s) failed.` : ''}`}
            onDismiss={() => undefined}
          />

          {result.failureCount > 0 && (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-2">Row</th>
                    <th className="px-4 py-2">Title</th>
                    <th className="px-4 py-2">Result</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {result.results
                    .filter((rowResult) => rowResult.error)
                    .map((rowResult) => (
                      <tr key={rowResult.rowNumber}>
                        <td className="px-4 py-2 text-gray-500">
                          {rowResult.rowNumber}
                        </td>

                        <td className="px-4 py-2 text-gray-700">
                          {rowResult.title || '—'}
                        </td>

                        <td className="px-4 py-2 text-red-600">
                          {rowResult.error}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-sm text-gray-500">
            Imported titles have no physical copies yet. Add copies from
            each book&apos;s details to make them available for circulation.
          </p>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              onClick={() => void onImported(result)}
            >
              Done
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Bulk book import"
      onClose={importing ? () => undefined : onClose}
    >
      <div className="space-y-5 p-5">
        <p className="text-sm text-gray-500">
          Download the template, fill in one row per title, then upload
          it here. Only the <span className="font-medium">title</span>{' '}
          column is required. Multiple authors in one cell should be
          separated with semicolons. New authors and categories found in
          the file are created automatically. Book IDs are generated
          automatically, and copies can be added afterwards from each
          book&apos;s details.
        </p>

        {formError && (
          <Feedback
            tone="error"
            message={formError}
            onDismiss={() => setFormError('')}
          />
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={downloadBookImportTemplate}
          >
            <Download className="h-4 w-4" />
            Download CSV template
          </Button>

          <Button
            type="button"
            variant="secondary"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            {fileName ? 'Choose a different file' : 'Choose CSV file'}
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            aria-label="Upload book import CSV"
            onChange={(event) =>
              void handleFileChange(event)
            }
          />
        </div>

        {fileName && previewRows.length > 0 && (
          <>
            <p className="text-sm text-gray-700">
              <span className="font-medium">{fileName}</span> —{' '}
              {previewRows.length}{' '}
              {previewRows.length === 1 ? 'row' : 'rows'}
              {invalidCount > 0
                ? ` · ${invalidCount} invalid`
                : ' · all rows valid'}
              {newCategoryCount > 0
                ? ` · ${newCategoryCount} new ${newCategoryCount === 1 ? 'category' : 'categories'}`
                : ''}
              {newAuthorCount > 0
                ? ` · ${newAuthorCount} new ${newAuthorCount === 1 ? 'author' : 'authors'}`
                : ''}
            </p>

            <div className="max-h-96 overflow-auto rounded-lg border border-gray-200">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-2">Row</th>
                    <th className="px-4 py-2">Title</th>
                    <th className="px-4 py-2">ISBN</th>
                    <th className="px-4 py-2">Category</th>
                    <th className="px-4 py-2">Authors</th>
                    <th className="px-4 py-2">Status</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {previewRows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="px-4 py-2 text-gray-500">
                        {row.rowNumber}
                      </td>

                      <td className="px-4 py-2 font-medium text-primary-900">
                        {row.title || '—'}
                      </td>

                      <td className="px-4 py-2 text-gray-600">
                        {row.isbn ?? '—'}
                      </td>

                      <td className="px-4 py-2 text-gray-600">
                        {row.categoryName ?? 'Uncategorized'}
                        {row.categoryIsNew && (
                          <Badge tone="warning" className="ml-2">
                            New
                          </Badge>
                        )}
                      </td>

                      <td className="px-4 py-2 text-gray-600">
                        {row.authorNames.length > 0
                          ? row.authorNames.join('; ')
                          : '—'}
                        {row.newAuthorNames.length > 0 && (
                          <Badge tone="warning" className="ml-2">
                            {row.newAuthorNames.length} new
                          </Badge>
                        )}
                      </td>

                      <td className="px-4 py-2">
                        {row.errors.length > 0 ? (
                          <ul className="list-disc pl-4 text-red-600">
                            {row.errors.map((message) => (
                              <li key={message}>{message}</li>
                            ))}
                          </ul>
                        ) : (
                          <Badge tone="success">Ready</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {invalidCount > 0 && (
              <p className="text-sm text-red-600">
                Fix all invalid rows and upload the corrected CSV. No
                books will be imported while validation errors exist.
              </p>
            )}
          </>
        )}

        <div className="flex justify-end gap-3">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={importing}
          >
            Cancel
          </Button>

          <Button
            type="button"
            loading={importing}
            disabled={
              importing ||
              rows.length === 0 ||
              invalidCount > 0
            }
            onClick={() => void handleImport()}
          >
            Import {rows.length > 0 ? `${rows.length} ` : ''}
            {rows.length === 1 ? 'book' : 'books'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
