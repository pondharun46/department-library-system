import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';

import {
  BookOpen,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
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
import { Spinner } from '@/components/ui/Spinner';

import { useAuth } from '@/hooks/useAuth';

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
  filterBooks,
  getAuthors,
  getBooks,
  getCategories,
  updateBook,
  updateBookCopy,
} from '@/services/books';

import {
  getPendingReservationBookIds,
} from '@/services/reservations';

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

  const [allBooks, setAllBooks] = useState<BookWithDetails[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pendingReservationBookIds, setPendingReservationBookIds] =
    useState<string[]>([]);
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
      pendingReservationBookIds,
    ] = await Promise.all([
      getBooks(),
      getAuthors(),
      getCategories(),
      getPendingReservationBookIds(),
    ]);

      setAllBooks(bookRows);
      setAuthors(authorRows);
      setCategories(categoryRows);
      setPendingReservationBookIds(pendingReservationBookIds);                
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
  /* FILTERED BOOKS                                                           */
  /* ------------------------------------------------------------------------ */
const books = useMemo(() => {
  if (filters.status !== 'reserved') {
    return filterBooks(allBooks, filters);
  }

  const baseFilters = {
    ...filters,
    status: 'all' as const,
  };

  return filterBooks(allBooks, baseFilters).filter(
    (book) =>
      pendingReservationBookIds.includes(book.id) ||
      book.copies.some(
        (copy) => copy.status === 'reserved',
      ),
  );
}, [
  allBooks,
  filters,
  pendingReservationBookIds,
]);


  const catalogRows = useMemo<
    Array<{
      book: BookWithDetails;
      copy: BookCopy | null;
    }>
  >(() => {
    return books.flatMap(
      (
        book: BookWithDetails,
      ): Array<{
        book: BookWithDetails;
        copy: BookCopy | null;
      }> => {
        if (book.copies.length === 0) {
          return [
            {
              book,
              copy: null,
            },
          ];
        }

        return book.copies.map(
          (copy: BookCopy): {
            book: BookWithDetails;
            copy: BookCopy | null;
          } => ({
            book,
            copy,
          }),
        );
      },
    );
  }, [books]);

  /* ------------------------------------------------------------------------ */
  /* HELPERS                                                                  */
  /* ------------------------------------------------------------------------ */

  const showSuccess = (message: string) => {
    setError('');
    setNotice(message);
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
  /* RENDER                                                                   */
  /* ------------------------------------------------------------------------ */

  return (
    <div className="space-y-6">

      {/* PAGE HEADER */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-primary-900">
            Books
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            Browse the library catalog and manage titles,
            authors, and physical copies.
          </p>
        </div>

        {canManage && (
          <Button
            type="button"
            onClick={() => setEditingBook('new')}
          >
            <Plus className="h-4 w-4" />
            Add book
          </Button>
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
      <Card>
        <CardBody>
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
        </CardBody>
      </Card>

    {/* CATALOG */}
    <Card>
      <CardHeader
      title="Catalog"
      subtitle={`${books.length} ${
        books.length === 1 ? 'title' : 'titles'
      } · ${books.reduce(
        (total, book) => total + book.copies.length,
        0,
      )} physical ${
        books.reduce(
        (total, book) => total + book.copies.length,
        0,
      ) === 1
        ? 'copy'
        : 'copies'
    }`}
    action={
      <BookOpen className="h-5 w-5 text-gray-400" />
    }
  />
      
        <CardBody className="p-0">
          {loading ? (
            <div className="flex min-h-64 items-center justify-center">
              <Spinner label="Loading catalog..." />
            </div>
          ) : catalogRows.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No books found"
              description="Try a different search or filter."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1500px] text-left text-sm">

                <thead className="border-y border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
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

                <tbody className="divide-y divide-gray-100">

                  {catalogRows.map(
                    ({ book, copy }) => (
                      <tr
                        key={`${book.id}-${copy?.id ?? 'no-copy'}`}
                        className="hover:bg-gray-50"
                      >

                        <td className="px-5 py-4 text-xs font-mono text-gray-500">
                          {book.book_code}
                        </td>

                        <td className="px-5 py-4">
                          <p className="font-medium text-primary-900">
                            {book.title}
                          </p>
                        </td>

                        <td className="px-5 py-4 text-gray-600">
                          {copy?.accession_number ??
                            'No physical copy'}
                        </td>

                        <td className="px-5 py-4 text-gray-600">
                          {formatAuthorNames(book)}
                        </td>

                        <td className="px-5 py-4 text-gray-600">
                          {book.publisher ?? '—'}
                        </td>

                        <td className="px-5 py-4 text-gray-600">
                          {book.isbn ?? '—'}
                        </td>

                        <td className="px-5 py-4 text-gray-600">
                          {book.category?.name ??
                            'Uncategorized'}
                        </td>

                        <td className="px-5 py-4 text-gray-600">
                          {book.book_type}
                        </td>

                        <td className="px-5 py-4 text-gray-600">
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
                          <div className="flex justify-end gap-1">

                            <IconButton
                              label="View book"
                              onClick={() =>
                                setSelectedBook(book)
                              }
                            >
                              <Eye className="h-4 w-4" />
                            </IconButton>

                            {canManage && (
                              <>
                                <IconButton
                                  label="Edit book"
                                  onClick={() =>
                                    setEditingBook(book)
                                  }
                                >
                                  <Pencil className="h-4 w-4" />
                                </IconButton>

                                <IconButton
                                  label="Delete book"
                                  onClick={() =>
                                    void handleDeleteBook(
                                      book,
                                    )
                                  }
                                >
                                  <Trash2 className="h-4 w-4" />
                                </IconButton>

                                {copy && (
                                  <IconButton
                                    label="Edit copy"
                                    onClick={() =>
                                      setEditingCopy({
                                        book,
                                        copy,
                                      })
                                    }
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
  onClick,
  children,
}: {
  label: string;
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
        copy?.replacement_price ?? 0,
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

          <Field label="Replacement price" required>
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              required
              value={fields.replacement_price}
              onChange={(event) =>
                setField(
                  'replacement_price',
                  Number(event.target.value),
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
  const emptyCopy =
    (): BookCopyWriteInput => ({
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
      replacement_price: 0,
    });

  const [copies, setCopies] =
    useState<BookCopyWriteInput[]>([
      emptyCopy(),
    ]);

  const [saving, setSaving] =
    useState(false);

  const [formError, setFormError] =
    useState('');


  const updateCopy = <
    K extends keyof BookCopyWriteInput
  >(
    index: number,
    field: K,
    value: BookCopyWriteInput[K],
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

    setSaving(true);
    setFormError('');

    try {
      await onSave(copies);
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

              <Field label="Replacement price" required>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={copy.replacement_price}
                  onChange={(event) =>
                    updateCopy(
                      index,
                      'replacement_price',
                      Number(event.target.value),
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