-- Migration: Fix security vulnerabilities in atomic issue and return RPCs

-- Drop the old functions since we are changing their signatures
DROP FUNCTION IF EXISTS issue_book(uuid, uuid, uuid, timestamptz);
DROP FUNCTION IF EXISTS return_book(uuid, uuid);

CREATE OR REPLACE FUNCTION issue_book(
  p_member_id uuid,
  p_book_copy_id uuid,
  p_due_date timestamptz
) RETURNS jsonb AS $$
DECLARE
  v_member record;
  v_active_loans integer;
  v_copy_status text;
  v_loan record;
  v_caller_role text;
  v_issued_by uuid;
BEGIN
  v_issued_by := auth.uid();
  IF v_issued_by IS NULL THEN
    RAISE EXCEPTION 'Not authenticated.';
  END IF;

  -- 1. Verify caller role
  SELECT role INTO v_caller_role FROM profiles WHERE id = v_issued_by;
  IF v_caller_role NOT IN ('admin', 'librarian', 'staff') THEN
    RAISE EXCEPTION 'Unauthorized: Only library staff can issue books.';
  END IF;

  -- 2. Validate member
  SELECT * INTO v_member
  FROM members
  WHERE id = p_member_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found.';
  END IF;

  IF NOT v_member.is_active THEN
    RAISE EXCEPTION 'Member is inactive and cannot borrow books.';
  END IF;

  IF v_member.expiry_date IS NOT NULL AND v_member.expiry_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Membership has expired.';
  END IF;

  -- 3. Check borrowing limit
  SELECT count(*) INTO v_active_loans
  FROM loans
  WHERE member_id = p_member_id AND status IN ('active', 'overdue');

  IF v_active_loans >= v_member.max_books THEN
    RAISE EXCEPTION 'Member has reached their borrowing limit of % books.', v_member.max_books;
  END IF;

  -- 4. Validate book copy is available (with row lock)
  SELECT status INTO v_copy_status
  FROM book_copies
  WHERE id = p_book_copy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book copy not found.';
  END IF;

  IF v_copy_status != 'available' THEN
    RAISE EXCEPTION 'Book copy is not available (current status: %).', v_copy_status;
  END IF;

  -- 5. Update book copy status
  UPDATE book_copies
  SET status = 'issued', updated_at = now()
  WHERE id = p_book_copy_id;

  -- 6. Create loan
  INSERT INTO loans (
    member_id,
    book_copy_id,
    issued_by,
    due_date,
    status
  ) VALUES (
    p_member_id,
    p_book_copy_id,
    v_issued_by,
    p_due_date,
    'active'
  ) RETURNING * INTO v_loan;

  RETURN to_jsonb(v_loan);
END;
$$ LANGUAGE plpgsql SECURITY INVOKER;


CREATE OR REPLACE FUNCTION return_book(
  p_loan_id uuid
) RETURNS void AS $$
DECLARE
  v_loan record;
  v_caller_role text;
  v_returned_to uuid;
BEGIN
  v_returned_to := auth.uid();
  IF v_returned_to IS NULL THEN
    RAISE EXCEPTION 'Not authenticated.';
  END IF;

  -- 1. Verify caller role
  SELECT role INTO v_caller_role FROM profiles WHERE id = v_returned_to;
  IF v_caller_role NOT IN ('admin', 'librarian', 'staff') THEN
    RAISE EXCEPTION 'Unauthorized: Only library staff can process returns.';
  END IF;

  -- 2. Verify and lock loan
  SELECT * INTO v_loan
  FROM loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found.';
  END IF;

  IF v_loan.status IN ('returned', 'lost') THEN
    RAISE EXCEPTION 'This loan is already closed (%).', v_loan.status;
  END IF;

  -- 3. Update loan
  UPDATE loans
  SET status = 'returned',
      returned_at = now(),
      returned_to = v_returned_to,
      updated_at = now()
  WHERE id = p_loan_id;

  -- 4. Update copy to available
  UPDATE book_copies
  SET status = 'available',
      updated_at = now()
  WHERE id = v_loan.book_copy_id;

END;
$$ LANGUAGE plpgsql SECURITY INVOKER;

-- Restrict execute permissions
REVOKE EXECUTE ON FUNCTION issue_book(uuid, uuid, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION return_book(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION issue_book(uuid, uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION return_book(uuid) TO authenticated;
