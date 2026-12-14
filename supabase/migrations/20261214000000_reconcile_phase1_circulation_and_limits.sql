-- Phase 1: reconcile circulation limits and re-assert hardened circulation RPCs.
BEGIN;

ALTER TABLE public.members
  DROP CONSTRAINT IF EXISTS members_max_books_check;
ALTER TABLE public.members
  ADD CONSTRAINT members_max_books_check CHECK (max_books > 0);

CREATE OR REPLACE FUNCTION public.issue_book(
  p_member_id uuid,
  p_book_copy_id uuid,
  p_due_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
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
  v_profile_active boolean;
BEGIN
  v_issued_by := auth.uid();

  IF v_issued_by IS NULL THEN
    RAISE EXCEPTION 'Not authenticated.';
  END IF;

  SELECT role
  INTO v_caller_role
  FROM public.profiles
  WHERE id = v_issued_by
    AND is_active = true;

  IF v_caller_role IS NULL
     OR v_caller_role NOT IN ('admin', 'librarian', 'staff') THEN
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

  SELECT p.is_active
  INTO v_profile_active
  FROM public.profiles p
  WHERE p.id = v_member.profile_id;

  IF v_profile_active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Member profile is inactive or missing.';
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

CREATE OR REPLACE FUNCTION public.return_book_with_condition(
  p_loan_id uuid,
  p_returned_to uuid,
  p_condition text,
  p_resolution text DEFAULT NULL::text,
  p_charge_amount numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_loan loans%ROWTYPE;
  v_returned_to uuid;
  v_member_profile_id uuid;
  v_fine_notifications boolean;
  v_condition_fine_id uuid;
  v_overdue_fine_id uuid;
  v_condition_fine_amount numeric(10,2) := 0;
  v_overdue_fine_amount numeric(10,2) := 0;
  v_overdue_days integer := 0;
  v_loan_status text;
  v_copy_status text;
  v_reason text;
  v_notification_title text;
  v_notification_message text;
  v_notification_type text;
  v_is_fine_notification boolean := false;
  v_settings record;
BEGIN
  v_caller_id := auth.uid();

  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role
  INTO v_caller_role
  FROM public.profiles
  WHERE id = v_caller_id
    AND is_active = true;

  IF v_caller_role IS NULL
     OR v_caller_role NOT IN ('admin', 'librarian') THEN
    RAISE EXCEPTION
      'Only administrators and librarians can return books';
  END IF;

  IF p_condition NOT IN (
    'good',
    'minor_damage',
    'major_damage',
    'lost'
  ) THEN
    RAISE EXCEPTION 'Invalid book condition';
  END IF;

  IF p_condition IN ('major_damage', 'lost')
     AND p_resolution NOT IN ('replace', 'charge') THEN
    RAISE EXCEPTION
      'Major damage or lost books require a resolution: Replace or Charge';
  END IF;

  IF p_condition = 'minor_damage'
     AND (p_charge_amount IS NULL OR p_charge_amount <= 0) THEN
    RAISE EXCEPTION
      'Minor damage requires a positive librarian-assessed amount';
  END IF;

  IF p_condition IN ('major_damage', 'lost')
     AND p_resolution = 'charge'
     AND (p_charge_amount IS NULL OR p_charge_amount <= 0) THEN
    RAISE EXCEPTION
      'Charge resolution requires a positive librarian-assessed amount';
  END IF;

  IF p_condition IN ('major_damage', 'lost')
     AND p_resolution = 'replace'
     AND COALESCE(p_charge_amount, 0) <> 0 THEN
    RAISE EXCEPTION
      'Replacement resolution cannot have a charge';
  END IF;

  SELECT *
  INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  IF v_loan.status IN ('returned', 'lost') THEN
    RAISE EXCEPTION 'This loan has already been closed';
  END IF;

  SELECT status
  INTO v_copy_status
  FROM public.book_copies
  WHERE id = v_loan.book_copy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book copy not found';
  END IF;

  SELECT
    m.profile_id,
    COALESCE(ns.fine_notifications, true)
  INTO
    v_member_profile_id,
    v_fine_notifications
  FROM public.members m
  LEFT JOIN public.notification_settings ns
    ON ns.user_id = m.profile_id
  WHERE m.id = v_loan.member_id;

  IF v_member_profile_id IS NULL THEN
    RAISE EXCEPTION
      'Member profile not found; notification cannot be created';
  END IF;

  SELECT *
  INTO v_settings
  FROM public.library_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Library settings are not configured.';
  END IF;

  v_returned_to := COALESCE(p_returned_to, v_caller_id);

  IF p_condition = 'lost' THEN
    v_loan_status := 'lost';
    v_copy_status := 'lost';
  ELSE
    v_loan_status := 'returned';
    v_copy_status := 'available';
  END IF;

  UPDATE public.loans
  SET
    status = v_loan_status,
    returned_at = now(),
    returned_to = v_returned_to,
    updated_at = now()
  WHERE id = p_loan_id;

  UPDATE public.book_copies
  SET
    status = v_copy_status,
    condition = CASE
      WHEN p_condition = 'good' THEN 'good'
      WHEN p_condition IN ('minor_damage', 'major_damage', 'lost')
        THEN 'damaged'
    END,
    updated_at = now()
  WHERE id = v_loan.book_copy_id;

  IF v_loan.due_date::date < CURRENT_DATE
     AND v_settings.fine_per_day > 0
     AND v_settings.max_fine > 0 THEN

    v_overdue_days :=
      CURRENT_DATE - v_loan.due_date::date;

    v_overdue_fine_amount :=
      LEAST(
        v_overdue_days * v_settings.fine_per_day,
        v_settings.max_fine
      );

    IF v_overdue_fine_amount > 0 THEN
      INSERT INTO public.fines (
        loan_id,
        member_id,
        amount,
        reason,
        status
      )
      VALUES (
        p_loan_id,
        v_loan.member_id,
        v_overdue_fine_amount,
        'Overdue fine - ' || v_overdue_days || ' days overdue',
        'pending'
      )
      RETURNING id INTO v_overdue_fine_id;
    END IF;
  END IF;

  IF p_condition = 'minor_damage' THEN
    v_condition_fine_amount := p_charge_amount;
    v_reason := 'Minor damage - librarian assessed charge';
  ELSIF p_condition = 'major_damage'
        AND p_resolution = 'charge' THEN
    v_condition_fine_amount := p_charge_amount;
    v_reason := 'Major damage - librarian assessed charge';
  ELSIF p_condition = 'lost'
        AND p_resolution = 'charge' THEN
    v_condition_fine_amount := p_charge_amount;
    v_reason := 'Lost book - librarian entered charge';
  END IF;

  IF v_condition_fine_amount > 0 THEN
    INSERT INTO public.fines (
      loan_id,
      member_id,
      amount,
      reason,
      status
    )
    VALUES (
      p_loan_id,
      v_loan.member_id,
      v_condition_fine_amount,
      v_reason,
      'pending'
    )
    RETURNING id INTO v_condition_fine_id;
  END IF;

  IF p_condition = 'good' THEN
    v_notification_title := 'Book Returned Successfully';
    v_notification_message :=
      'Your borrowed book has been returned successfully.';
    v_notification_type := 'success';

  ELSIF p_condition = 'minor_damage' THEN
    v_notification_title := 'Book Returned with Minor Damage';
    v_notification_message :=
      'Your returned book has minor damage. A charge of ₹'
      || v_condition_fine_amount
      || ' has been added.';
    v_notification_type := 'warning';
    v_is_fine_notification := true;

  ELSIF p_condition = 'major_damage'
        AND p_resolution = 'replace' THEN
    v_notification_title := 'Book Requires Replacement';
    v_notification_message :=
      'The returned book has major damage and requires replacement.';
    v_notification_type := 'warning';

  ELSIF p_condition = 'major_damage'
        AND p_resolution = 'charge' THEN
    v_notification_title := 'Major Damage Charge Added';
    v_notification_message :=
      'A major-damage charge of ₹'
      || v_condition_fine_amount
      || ' has been added for the returned book.';
    v_notification_type := 'warning';
    v_is_fine_notification := true;

  ELSIF p_condition = 'lost'
        AND p_resolution = 'replace' THEN
    v_notification_title := 'Book Marked as Lost';
    v_notification_message :=
      'The borrowed book has been marked as lost. Replacement is required.';
    v_notification_type := 'warning';

  ELSIF p_condition = 'lost'
        AND p_resolution = 'charge' THEN
    v_notification_title := 'Lost Book Charge Added';
    v_notification_message :=
      'A lost-book charge of ₹'
      || v_condition_fine_amount
      || ' has been added.';
    v_notification_type := 'warning';
    v_is_fine_notification := true;
  END IF;

  IF NOT v_is_fine_notification
     OR v_fine_notifications = true THEN
    INSERT INTO public.notifications (
      user_id,
      title,
      message,
      type,
      is_read
    )
    VALUES (
      v_member_profile_id,
      v_notification_title,
      v_notification_message,
      v_notification_type,
      false
    );
  END IF;

  RETURN jsonb_build_object(
    'loan_id', p_loan_id,
    'returned_to', v_returned_to,
    'condition', p_condition,
    'resolution', p_resolution,
    'overdue_days', v_overdue_days,
    'overdue_fine_amount', COALESCE(v_overdue_fine_amount, 0),
    'overdue_fine_id', v_overdue_fine_id,
    'condition_fine_amount', COALESCE(v_condition_fine_amount, 0),
    'condition_fine_id', v_condition_fine_id,
    'charge_amount',
      COALESCE(v_condition_fine_amount, 0),
    'loan_status', v_loan_status,
    'copy_status', v_copy_status,
    'notification_user_id', v_member_profile_id,
    'notification_created',
      NOT v_is_fine_notification OR v_fine_notifications = true
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.issue_book(uuid, uuid, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.issue_book(uuid, uuid, date) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.return_book_with_condition(uuid, uuid, text, text, numeric) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.return_book_with_condition(uuid, uuid, text, text, numeric) TO authenticated;

COMMIT;
