-- Add a human-friendly library Book ID.
-- The existing books.id remains the internal primary key.

ALTER TABLE public.books
ADD COLUMN IF NOT EXISTS book_code text;

-- Generate BK000001, BK000002, ...
CREATE SEQUENCE IF NOT EXISTS public.book_code_seq;

-- Populate codes for any existing books first.
WITH numbered_books AS (
  SELECT
    id,
    'BK' || LPAD(
      ROW_NUMBER() OVER (ORDER BY created_at, id)::text,
      6,
      '0'
    ) AS generated_code
  FROM public.books
  WHERE book_code IS NULL
)
UPDATE public.books AS b
SET book_code = nb.generated_code
FROM numbered_books AS nb
WHERE b.id = nb.id;

-- Move the sequence past the existing records.
SELECT setval(
  'public.book_code_seq',
  COALESCE(
    (
      SELECT COUNT(*)
      FROM public.books
      WHERE book_code IS NOT NULL
    ),
    0
  )
);

-- Automatically generate the next Book ID.
CREATE OR REPLACE FUNCTION public.generate_book_code()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.book_code IS NULL OR BTRIM(NEW.book_code) = '' THEN
    NEW.book_code :=
      'BK' || LPAD(
        nextval('public.book_code_seq')::text,
        6,
        '0'
      );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS books_generate_book_code
ON public.books;

CREATE TRIGGER books_generate_book_code
BEFORE INSERT ON public.books
FOR EACH ROW
EXECUTE FUNCTION public.generate_book_code();

-- Every book must have a unique human-readable ID.
ALTER TABLE public.books
ALTER COLUMN book_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS books_book_code_unique
ON public.books(book_code);