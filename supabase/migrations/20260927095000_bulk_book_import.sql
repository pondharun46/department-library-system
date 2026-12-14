-- Bulk book import support.
-- Keeps the existing CB#### book-code convention.
-- The import RPC is SECURITY INVOKER so existing RLS policies remain effective.

CREATE OR REPLACE FUNCTION public.allocate_next_cb_book_code()
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_max_number integer;
BEGIN
  PERFORM pg_advisory_xact_lock(28473191);

  SELECT COALESCE(
    MAX((substring(upper(b.book_code) FROM 3))::integer),
    0
  )
  INTO v_max_number
  FROM public.books AS b
  WHERE upper(b.book_code) ~ '^CB[0-9]+$';

  RETURN 'CB' || lpad((v_max_number + 1)::text, 4, '0');
END;
$$;

COMMENT ON FUNCTION public.allocate_next_cb_book_code() IS
  'Atomically allocates the next CB#### library book code for catalog creation.';

CREATE OR REPLACE FUNCTION public.bulk_import_books(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_row jsonb;
  v_row_no integer;
  v_title text;
  v_isbn text;
  v_author_name text;
  v_publisher text;
  v_category_name text;
  v_book_type text;
  v_language text;
  v_subtitle text;
  v_description text;
  v_publication_year integer;
  v_edition text;
  v_pages integer;
  v_shelf_location text;
  v_copies integer;
  v_book_code text;
  v_book_id uuid;
  v_category_id uuid;
  v_author_id uuid;
  v_accession text;
  v_author_names text[];
  v_author_key text;
  v_copy_no integer;
  v_imported integer := 0;
  v_total integer;
  v_book_ids jsonb := '[]'::jsonb;
BEGIN
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'Bulk import data must be a JSON array.'
      USING ERRCODE = 'P0001';
  END IF;

  v_total := jsonb_array_length(p_rows);

  IF v_total = 0 THEN
    RAISE EXCEPTION 'Bulk import must contain at least one book.'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(28473191);

  CREATE TEMP TABLE _bulk_book_rows (
    row_no integer PRIMARY KEY,
    title text NOT NULL,
    isbn text,
    author_names text[] NOT NULL,
    publisher text,
    category_name text,
    book_type text NOT NULL,
    language text NOT NULL,
    subtitle text,
    description text,
    publication_year integer,
    edition text,
    pages integer,
    shelf_location text,
    copies integer NOT NULL
  ) ON COMMIT DROP;
  