-- Drop the unique constraint on books.isbn so bulk import can allow
-- duplicate ISBNs already present in the catalog.

ALTER TABLE public.books DROP CONSTRAINT IF EXISTS books_isbn_key;
