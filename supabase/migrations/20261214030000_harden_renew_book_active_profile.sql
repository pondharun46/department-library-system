-- Phase 2 follow-up: harden renew_book caller authorization.
-- renew_book(uuid, date) already filters profiles with AND is_active = true,
-- but the guard IF v_caller_role NOT IN ('admin','librarian') does not catch
-- a NULL role (inactive profile), since NULL NOT IN (...) evaluates to NULL.
-- Add an explicit IS NULL check, mirroring the hardened issue_book / return_book
-- pattern. HOD remains excluded from circulation mutations (consistent with
-- issue_book and return_book_with_condition).
BEGIN;

CREATE OR REPLACE FUNCTION public.renew_book(
  p_loan_id uuid,
  p_new_due_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','pg_catalog'
AS $function$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_loan loans%ROWTYPE;
  v_max_renewals integer;
  v_new_due_date timestamptz;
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
    RAISE EXCEPTION 'Only active administrators and librarians can renew books.';
  END IF;

  SELECT max_renewals
  INTO v_max_renewals
  FROM public.library_settings
  WHERE id = 1;

  IF v_max_renewals IS NULL OR v_max_renewals < 0 THEN
    RAISE EXCEPTION 'Invalid maximum renewals setting.';
  END IF;

  IF p_new_due_date IS NULL THEN
    RAISE EXCEPTION 'New due date is required.';
  END IF;

  IF p_new_due_date <= CURRENT_DATE THEN
    RAISE EXCEPTION 'New due date must be in the future.';
  END IF;

  SELECT *
  INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found.';
  END IF;

  IF v_loan.status <> 'active' THEN
    RAISE EXCEPTION 'Only active loans can be renewed.';
  END IF;

  IF p_new_due_date <= v_loan.due_date::date THEN
    RAISE EXCEPTION 'New due date must be after the current due date.';
  END IF;

  IF v_loan.renewal_count >= v_max_renewals THEN
    RAISE EXCEPTION 'Maximum renewal limit reached.';
  END IF;

  v_new_due_date := p_new_due_date::timestamptz;

  UPDATE public.loans
  SET
    due_date = v_new_due_date,
    renewal_count = renewal_count + 1,
    updated_at = now()
  WHERE id = p_loan_id
  RETURNING * INTO v_loan;

  RETURN jsonb_build_object(
    'loan', to_jsonb(v_loan),
    'renewal_count', v_loan.renewal_count,
    'max_renewals', v_max_renewals,
    'new_due_date', v_new_due_date
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.renew_book(uuid, date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.renew_book(uuid, date) TO authenticated;

COMMIT;
