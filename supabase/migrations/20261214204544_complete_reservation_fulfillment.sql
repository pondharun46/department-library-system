-- Complete reservation fulfillment, pickup holds, and expiry (P2-09).
--
-- Existing create/cancel flows are preserved. This migration adds:
--   * reservation pickup/hold fields and one active hold per book;
--   * expire_reservations(), which expires overdue notified holds and
--     promotes the next pending reservation (scheduled daily by pg_cron);
--   * transactional fulfillment in issue_book when the issued copy is
--     held for the borrowing member;
--   * head-of-queue hold + notification in return_book_with_condition
--     when a good returned copy becomes available.
--
-- Fulfillment is intentionally soft-enforced: issuing a held copy to a
-- different member remains possible at the RPC level. The application
-- surfaces a warning before that override. All changes are additive and
-- idempotent. No existing migrations are modified.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron;

ALTER TABLE public.reservations
  ADD COLUMN IF NOT EXISTS notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS fulfilled_at timestamptz,
  ADD COLUMN IF NOT EXISTS fulfilled_loan_id uuid
    REFERENCES public.loans(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS held_copy_id uuid
    REFERENCES public.book_copies(id) ON DELETE SET NULL;

ALTER TABLE public.notification_settings
  ADD COLUMN IF NOT EXISTS reservation_notifications boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_reservations_book_status_reserved
  ON public.reservations(book_id, status, reserved_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reservations_one_active_hold_per_book
  ON public.reservations(book_id)
  WHERE status = 'pending' AND notified_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_reservation_dedupe
  ON public.notifications (
    (metadata ->> 'reservation_id'),
    (metadata ->> 'notification_kind')
  );

CREATE OR REPLACE FUNCTION public.expire_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
  v_setting record;
  expired_row record;
  next_row record;
  expired_count integer := 0;
  v_expires_at timestamptz;
BEGIN
  SELECT *
  INTO v_setting
  FROM public.library_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Library settings are not configured.';
  END IF;

  -- Backfill legacy pending holds that predate expiry timestamps.
  UPDATE public.reservations r
  SET
    expires_at = r.reserved_at
      + make_interval(days => GREATEST(v_setting.reservation_expiry_days, 1)),
    updated_at = now()
  WHERE r.status = 'pending'
    AND r.notified_at IS NOT NULL
    AND r.expires_at IS NULL;

  FOR expired_row IN
    SELECT *
    FROM public.reservations
    WHERE status = 'pending'
      AND notified_at IS NOT NULL
      AND expires_at IS NOT NULL
      AND expires_at < now()
    ORDER BY expires_at ASC
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.reservations
    SET
      status = 'expired',
      expires_at = NULL,
      held_copy_id = NULL,
      updated_at = now()
    WHERE id = expired_row.id;

    expired_count := expired_count + 1;

    IF expired_row.held_copy_id IS NOT NULL THEN
      -- Only re-hold the copy when it is still reserved. If a librarian
      -- soft-overrode the hold and issued it, leave it issued and do not
      -- notify the next member against an unavailable copy.
      UPDATE public.book_copies
      SET status = 'available', updated_at = now()
      WHERE id = expired_row.held_copy_id
        AND status = 'reserved';

      IF NOT FOUND THEN
        CONTINUE;
      END IF;

      SELECT *
      INTO next_row
      FROM public.reservations
      WHERE book_id = expired_row.book_id
        AND status = 'pending'
        AND notified_at IS NULL
      ORDER BY reserved_at ASC, created_at ASC
      LIMIT 1
      FOR UPDATE;

      IF FOUND THEN
        v_expires_at := now()
          + make_interval(days => GREATEST(v_setting.reservation_expiry_days, 1));

        UPDATE public.reservations
        SET
          notified_at = now(),
          expires_at = v_expires_at,
          held_copy_id = expired_row.held_copy_id,
          updated_at = now()
        WHERE id = next_row.id;

        UPDATE public.book_copies
        SET status = 'reserved', updated_at = now()
        WHERE id = expired_row.held_copy_id;

        INSERT INTO public.notifications (
          user_id, title, message, type, is_read, metadata
        )
        SELECT
          m.profile_id,
          'Reserved book available',
          format(
            '"%s" is now available. Please collect it before %s.',
            b.title, v_expires_at::date
          ),
          'success',
          false,
          jsonb_build_object(
            'reservation_id', next_row.id,
            'book_id', next_row.book_id,
            'held_copy_id', expired_row.held_copy_id,
            'notification_kind', 'reservation_available',
            'expires_at', v_expires_at
          )
        FROM public.members m
        JOIN public.books b ON b.id = next_row.book_id
        WHERE m.id = next_row.member_id
          AND NOT EXISTS (
            SELECT 1
            FROM public.notification_settings ns
            WHERE ns.user_id = m.profile_id
              AND ns.reservation_notifications = false
          )
          AND NOT EXISTS (
            SELECT 1
            FROM public.notifications n
            WHERE n.user_id = m.profile_id
              AND n.metadata ->> 'reservation_id' = next_row.id::text
              AND n.metadata ->> 'notification_kind' = 'reservation_available'
          );
      END IF;
    END IF;
  END LOOP;

  RETURN expired_count;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.expire_reservations()
  FROM PUBLIC, anon, authenticated, service_role;

DO $$
BEGIN
  PERFORM cron.unschedule('expire-reservations')
  WHERE EXISTS (
    SELECT 1 FROM cron.job WHERE jobname = 'expire-reservations'
  );

  PERFORM cron.schedule(
    'expire-reservations',
    '15 0 * * *',
    $$ SELECT public.expire_reservations(); $$
  );
END $$;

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
  v_copy record;
  v_loan record;
  v_caller_role text;
  v_issued_by uuid;
  v_borrow_limit integer;
  v_profile_active boolean;
  v_reservation record;
  v_has_hold boolean := false;
  v_fulfilled_reservation_id uuid;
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

  -- Preserve the latest reconcile migration's staff-inclusive rule.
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

  SELECT *
  INTO v_copy
  FROM public.book_copies
  WHERE id = p_book_copy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book copy not found.';
  END IF;

  v_copy_status := v_copy.status;

  SELECT *
  INTO v_reservation
  FROM public.reservations
  WHERE held_copy_id = p_book_copy_id
    AND status = 'pending'
    AND notified_at IS NOT NULL
  ORDER BY reserved_at ASC, created_at ASC
  LIMIT 1
  FOR UPDATE;

  v_has_hold := FOUND;

  -- Soft enforcement (P2-09 confirmed scope): a held copy may still be
  -- issued to a different member; the application warns beforehand and
  -- the other member's hold is left to expire via expire_reservations().
  IF v_copy_status NOT IN ('available', 'reserved') THEN
    RAISE EXCEPTION
      'Book copy is not available (current status: %).',
      v_copy_status;
  END IF;

  IF v_copy_status = 'reserved' AND NOT v_has_hold THEN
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

  v_fulfilled_reservation_id := NULL;

  IF v_has_hold
     AND v_reservation.member_id = p_member_id
     AND v_reservation.held_copy_id = p_book_copy_id THEN
    UPDATE public.reservations
    SET
      status = 'fulfilled',
      fulfilled_at = now(),
      fulfilled_loan_id = v_loan.id,
      expires_at = NULL,
      held_copy_id = NULL,
      updated_at = now()
    WHERE id = v_reservation.id;

    v_fulfilled_reservation_id := v_reservation.id;
  END IF;

  RETURN to_jsonb(v_loan)
    || jsonb_build_object(
      'fulfilled_reservation_id', v_fulfilled_reservation_id,
      'held_for_member_id', CASE
        WHEN v_has_hold THEN v_reservation.member_id
        ELSE NULL
      END
    );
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
  v_next_reservation record;
  v_notified_reservation_id uuid;
  v_notified_book_id uuid;
  v_held_copy_id uuid;
  v_reservation_expires_at timestamptz;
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

  -- P2-07 status mapping, plus the P2-09 availability hold below.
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


  -- When a good copy becomes available, hold it for the head of the
  -- queue and notify that member. Other conditions never hold a copy.
  v_notified_reservation_id := NULL;
  v_notified_book_id := NULL;
  v_held_copy_id := NULL;
  v_reservation_expires_at := NULL;

  IF p_condition = 'good' THEN
    SELECT r.*
    INTO v_next_reservation
    FROM public.reservations r
    JOIN public.book_copies bc ON bc.book_id = r.book_id
    WHERE bc.id = v_loan.book_copy_id
      AND r.status = 'pending'
      AND r.notified_at IS NULL
    ORDER BY r.reserved_at ASC, r.created_at ASC
    LIMIT 1
    FOR UPDATE OF r;

    IF FOUND THEN
      v_copy_status := 'reserved';
      v_notified_reservation_id := v_next_reservation.id;
      v_notified_book_id := v_next_reservation.book_id;
      v_held_copy_id := v_loan.book_copy_id;
      v_reservation_expires_at := now()
        + make_interval(days => GREATEST(v_settings.reservation_expiry_days, 1));

      UPDATE public.reservations
      SET
        notified_at = now(),
        expires_at = v_reservation_expires_at,
        held_copy_id = v_loan.book_copy_id,
        updated_at = now()
      WHERE id = v_next_reservation.id;

      INSERT INTO public.notifications (
        user_id, title, message, type, is_read, metadata
      )
      SELECT
        m.profile_id,
        'Reserved book available',
        format(
          '"%s" is now available. Please collect it before %s.',
          b.title, v_reservation_expires_at::date
        ),
        'success',
        false,
        jsonb_build_object(
          'reservation_id', v_next_reservation.id,
          'book_id', v_next_reservation.book_id,
          'held_copy_id', v_loan.book_copy_id,
          'notification_kind', 'reservation_available',
          'expires_at', v_reservation_expires_at
        )
      FROM public.members m
      JOIN public.books b ON b.id = v_next_reservation.book_id
      WHERE m.id = v_next_reservation.member_id
        AND NOT EXISTS (
          SELECT 1
          FROM public.notification_settings ns
          WHERE ns.user_id = m.profile_id
            AND ns.reservation_notifications = false
        )
        AND NOT EXISTS (
          SELECT 1
          FROM public.notifications n
          WHERE n.user_id = m.profile_id
            AND n.metadata ->> 'reservation_id' = v_next_reservation.id::text
            AND n.metadata ->> 'notification_kind' = 'reservation_available'
        );
    END IF;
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
      NOT v_is_fine_notification OR v_fine_notifications = true,
    'notified_reservation_id', v_notified_reservation_id,
    'notified_book_id', v_notified_book_id,
    'held_copy_id', v_held_copy_id,
    'reservation_expires_at', v_reservation_expires_at
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.issue_book(uuid, uuid, date)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.issue_book(uuid, uuid, date)
  TO authenticated;

REVOKE EXECUTE ON FUNCTION public.return_book_with_condition(uuid, uuid, text, text, numeric)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.return_book_with_condition(uuid, uuid, text, text, numeric)
  TO authenticated;

COMMIT;

