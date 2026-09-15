-- Migration: Add atomic issue and return RPCs

CREATE OR REPLACE FUNCTION issue_book(
  p_member_id uuid,
  p_book_copy_id uuid,
  p_issued_by uuid,
  p_due_date timestamptz
) RETURNS jsonb AS $$
DECLARE
  v_member record;
  v_active_loans integer;
  v_copy_status text;
  v_loan record;
BEGIN
  -- 1. Validate member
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

  -- 2. Check borrowing limit
  SELECT count(*) INTO v_active_loans
  FROM loans
  WHERE member_id = p_member_id AND status IN ('active', 'overdue');

  IF v_active_loans >= v_member.max_books THEN
    RAISE EXCEPTION 'Member has reached their borrowing limit of % books.', v_member.max_books;
  END IF;

  -- 3. Validate book copy is available (with row lock)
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

  -- 4. Update book copy status
  UPDATE book_copies
  SET status = 'issued'
  WHERE id = p_book_copy_id;

  -- 5. Create loan
  INSERT INTO loans (
    member_id,
    book_copy_id,
    issued_by,
    due_date,
    status
  ) VALUES (
    p_member_id,
    p_book_copy_id,
    p_issued_by,
    p_due_date,
    'active'
  ) RETURNING * INTO v_loan;

  RETURN to_jsonb(v_loan);
END;
$$ LANGUAGE plpgsql SECURITY INVOKER;


CREATE OR REPLACE FUNCTION return_book(
  p_loan_id uuid,
  p_returned_to uuid
) RETURNS void AS $$
DECLARE
  v_loan record;
BEGIN
  -- 1. Verify and lock loan
  SELECT * INTO v_loan
  FROM loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found.';
  END IF;

  IF v_loan.status = 'returned' THEN
    RAISE EXCEPTION 'This loan is already returned.';
  END IF;

  -- 2. Update loan
  UPDATE loans
  SET status = 'returned',
      returned_at = now(),
      returned_to = p_returned_to
  WHERE id = p_loan_id;

  -- 3. Update copy to available
  UPDATE book_copies
  SET status = 'available'
  WHERE id = v_loan.book_copy_id;

END;
$$ LANGUAGE plpgsql SECURITY INVOKER;

