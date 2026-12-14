BEGIN;

CREATE OR REPLACE FUNCTION public.issue_book(
  p_member_id uuid,
  p_book_copy_id uuid,
  p_due_date date
)
RETURNS jsonb
LANGUAGE plpgsql
AS $function$
DECLARE
  v_member record;
  v_settings record;
  v_active_loans integer;
  v_outstanding_fine numeric;
  v_copy_status text;
  v_loan record;
  v_caller_role text;
  v_issued_by uuid;
  v_borrow_limit integer;
BEGIN
  v_issued_by := auth.uid();

  IF v_issued_by IS NULL THEN
    RAISE EXCEPTION 'Not authenticated.';
  END IF;

  SELECT role
  INTO v_caller_role
  FROM public.profiles
  WHERE id = v_issued_by;

  IF v_caller_role NOT IN ('admin', 'librarian', 'staff') THEN
    RAISE EXCEPTION 'Unauthorized: Only library staff can issue books.';
  END IF;

  SELECT *
  INTO v_member
  FROM public.members
  WHERE id = p_member_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found.';
  END IF;

  SELECT *
  INTO v_settings
  FROM public.library_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Library settings are not configured.';
  END IF;

  IF p_due_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Due date must be today or a future date.';
  END IF;

  IF NOT v_member.is_active THEN
    RAISE EXCEPTION 'Member is inactive and cannot borrow books.';
  END IF;

  IF v_member.expiry_date IS NOT NULL
     AND v_member.expiry_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Membership has expired.';
  END IF;

  IF v_settings.block_borrowing_on_max_fine = true THEN
    SELECT COALESCE(SUM(amount), 0)
    INTO v_outstanding_fine
    FROM public.fines
    WHERE member_id = p_member_id
      AND status = 'pending';

    IF v_outstanding_fine >= v_settings.max_fine THEN
      RAISE EXCEPTION
        'Borrowing blocked: outstanding fine of ₹% has reached the maximum allowed fine of ₹%.',
        v_outstanding_fine,
        v_settings.max_fine;
    END IF;
  END IF;

  v_borrow_limit :=
    CASE v_member.membership_type::text
      WHEN 'student' THEN v_settings.student_borrow_limit
      WHEN 'faculty' THEN v_settings.faculty_borrow_limit
      ELSE COALESCE(v_member.max_books, 0)
    END;

  SELECT count(*)
  INTO v_active_loans
  FROM public.loans
  WHERE member_id = p_member_id
    AND status IN ('active', 'overdue');

  IF v_active_loans >= v_borrow_limit THEN
    RAISE EXCEPTION
      'Member has reached their borrowing limit of % books.',
      v_borrow_limit;
  END IF;

  SELECT status
  INTO v_copy_status
  FROM public.book_copies
  WHERE id = p_book_copy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book copy not found.';
  END IF;

  IF v_copy_status != 'available' THEN
    RAISE EXCEPTION
      'Book copy is not available (current status: %).',
      v_copy_status;
  END IF;

  UPDATE public.book_copies
  SET
    status = 'issued',
    updated_at = now()
  WHERE id = p_book_copy_id;

  INSERT INTO public.loans (
    member_id,
    book_copy_id,
    issued_by,
    due_date,
    status
  )
  VALUES (
    p_member_id,
    p_book_copy_id,
    v_issued_by,
    p_due_date,
    'active'
  )
  RETURNING *
  INTO v_loan;

  RETURN to_jsonb(v_loan);
END;
$function$;

GRANT EXECUTE
ON FUNCTION public.issue_book(uuid, uuid, date)
TO authenticated;

COMMIT;
