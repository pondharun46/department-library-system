-- Phase 2 follow-up: require active caller profile in return_book.
-- The existing return_book(uuid) looks up the caller with
--   WHERE id = v_caller_id
-- without AND is_active = true, so an inactive-profile admin/librarian
-- could still execute it. Mirror the hardened issue_book pattern from
-- 20261214000000_reconcile_phase1_circulation_and_limits.sql.
BEGIN;

CREATE OR REPLACE FUNCTION public.return_book(
  p_loan_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_loan loans%ROWTYPE;
BEGIN
  v_caller_id := auth.uid();

  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT role
  INTO v_caller_role
  FROM public.profiles
  WHERE id = v_caller_id
    AND is_active = true;

  IF v_caller_role IS NULL
     OR v_caller_role NOT IN ('admin', 'librarian') THEN
    RAISE EXCEPTION 'Only active administrators and librarians can return books.';
  END IF;

  SELECT *
  INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found.';
  END IF;

  IF v_loan.status IN ('returned', 'lost') THEN
    RAISE EXCEPTION 'This loan has already been closed.';
  END IF;

  UPDATE public.loans
  SET
    status = 'returned',
    returned_at = now(),
    returned_to = v_caller_id,
    updated_at = now()
  WHERE id = p_loan_id;

  UPDATE public.book_copies
  SET
    status = 'available',
    updated_at = now()
  WHERE id = v_loan.book_copy_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.return_book(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.return_book(uuid) TO authenticated;

COMMIT;
