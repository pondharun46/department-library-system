-- ============================================================
-- HARDEN ISSUE / RETURN RPC AUTHORIZATION
-- Only Administrator and Librarian may perform circulation.
-- ============================================================


-- ============================================================
-- ISSUE BOOK
-- Existing return type: jsonb
-- ============================================================

CREATE OR REPLACE FUNCTION public.issue_book(
  p_member_id uuid,
  p_book_copy_id uuid,
  p_due_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_member members%ROWTYPE;
  v_copy book_copies%ROWTYPE;
  v_active_loans integer;
  v_loan loans%ROWTYPE;
BEGIN
  v_caller_id := auth.uid();

  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role
  INTO v_caller_role
  FROM profiles
  WHERE id = v_caller_id;

  IF v_caller_role NOT IN ('admin', 'librarian') THEN
    RAISE EXCEPTION 'Only administrators and librarians can issue books';
  END IF;

  IF p_due_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Due date cannot be before today';
  END IF;

  SELECT *
  INTO v_member
  FROM members
  WHERE id = p_member_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found';
  END IF;

  IF NOT v_member.is_active THEN
    RAISE EXCEPTION 'Member membership is inactive';
  END IF;

  IF v_member.expiry_date IS NOT NULL
     AND v_member.expiry_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Member membership has expired';
  END IF;

  SELECT COUNT(*)
  INTO v_active_loans
  FROM loans
  WHERE member_id = p_member_id
    AND status IN ('active', 'overdue');

  IF v_active_loans >= v_member.max_books THEN
    RAISE EXCEPTION 'Member has reached the maximum borrowing limit';
  END IF;

  SELECT *
  INTO v_copy
  FROM book_copies
  WHERE id = p_book_copy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book copy not found';
  END IF;

  IF v_copy.status <> 'available' THEN
    RAISE EXCEPTION 'Book copy is not available';
  END IF;

  UPDATE book_copies
  SET status = 'issued',
      updated_at = now()
  WHERE id = p_book_copy_id;

  INSERT INTO loans (
    member_id,
    book_copy_id,
    issued_by,
    issue_date,
    due_date,
    status
  )
  VALUES (
    p_member_id,
    p_book_copy_id,
    v_caller_id,
    CURRENT_DATE,
    p_due_date,
    'active'
  )
  RETURNING *
  INTO v_loan;

  RETURN jsonb_build_object(
    'loan', to_jsonb(v_loan)
  );
END;
$$;


-- ============================================================
-- RETURN BOOK
-- Existing return type: void
-- ============================================================

CREATE OR REPLACE FUNCTION public.return_book(
  p_loan_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_loan loans%ROWTYPE;
BEGIN
  v_caller_id := auth.uid();

  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role
  INTO v_caller_role
  FROM profiles
  WHERE id = v_caller_id;

  IF v_caller_role NOT IN ('admin', 'librarian') THEN
    RAISE EXCEPTION 'Only administrators and librarians can return books';
  END IF;

  SELECT *
  INTO v_loan
  FROM loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  IF v_loan.status IN ('returned', 'lost') THEN
    RAISE EXCEPTION 'This loan has already been closed';
  END IF;

  UPDATE loans
  SET status = 'returned',
      returned_at = now(),
      returned_to = v_caller_id,
      updated_at = now()
  WHERE id = p_loan_id;

  UPDATE book_copies
  SET status = 'available',
      updated_at = now()
  WHERE id = v_loan.book_copy_id;
END;
$$;


-- ============================================================
-- EXECUTION PRIVILEGES
-- ============================================================

REVOKE EXECUTE
ON FUNCTION public.issue_book(uuid, uuid, date)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.issue_book(uuid, uuid, date)
TO authenticated;

REVOKE EXECUTE
ON FUNCTION public.return_book(uuid)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.return_book(uuid)
TO authenticated;