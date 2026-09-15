-- Add book classification while preserving every existing book row.
ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS book_type text NOT NULL DEFAULT 'General';

ALTER TABLE public.books
  DROP CONSTRAINT IF EXISTS books_book_type_check;

ALTER TABLE public.books
  ADD CONSTRAINT books_book_type_check
  CHECK (book_type IN (
    'Textbook',
    'Reference',
    'Research',
    'Fiction',
    'Non-Fiction',
    'Journal',
    'Magazine',
    'Newspaper',
    'Competitive Exam',
    'General'
  ));
