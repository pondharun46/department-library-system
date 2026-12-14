-- Complete the lost/damaged replacement workflow (P2-07).
--
-- 1. return_book_with_condition: damaged copies were incorrectly returned
--    to 'available' status by 20261214000000 (only 'lost' was non-available).
--    They now go to 'damaged' status (minor/major damage), 'lost' stays
--    'lost', and 'good' returns to 'available'. All fine/notification logic
--    is unchanged from 20261214000000.
-- 2. loans.replacement_copy_id: durable link from a closed lost/damaged
--    loan to the verified replacement copy created by the application.
-- 3. Defensive reconciliation for schema drift between the tracked core
--    migration (20260823160000, no replacement_price / 'retired') and the
--    application (types + books service expect both). Idempotent no-ops
--    on databases that already have these objects.
--
-- No existing migrations are modified.

BEGIN;

-- ============================================================
-- 1. book_copies reconciliation (additive, idempotent)
-- ============================================================

ALTER TABLE public.book_copies
  ADD COLUMN IF NOT EXISTS replacement_price numeric NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'book_copies_status_check'
      AND conrelid = 'public.book_copies'::regclass
  ) THEN
    ALTER TABLE public.book_copies
      ADD CONSTRAINT book_copies_status_check
      CHECK (
        status IN (
          'available',
          'issued',
          'reserved',
          'lost',
          'damaged',
          'maintenance',
          'retired'
        )
      );
  END IF;
END $$;

-- ============================================================
-- 2. loans.replacement_copy_id (additive, nullable)
-- ============================================================

ALTER TABLE public.loans
  ADD COLUMN IF NOT EXISTS replacement_copy_id uuid
  REFERENCES public.book_copies(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_loans_replacement_copy
  ON public.loans(replacement_copy_id);

-- ============================================================
-- 3. return_book_with_condition with corrected copy status
--    (body identical to 20261214000000 except the status mapping)
-- ============================================================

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

  -- P2-07 fix: damaged copies must NOT become available again.
  IF p_condition = 'lost' THEN
    v_loan_status := 'lost';
    v_copy_status := 'lost';
  ELSIF p_condition IN ('minor_damage', 'major_damage') THEN
    v_loan_status := 'returned';
    v_copy_status := 'damaged';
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

REVOKE EXECUTE ON FUNCTION public.return_book_with_condition(uuid, uuid, text, text, numeric) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.return_book_with_condition(uuid, uuid, text, text, numeric) TO authenticated;

COMMIT;

