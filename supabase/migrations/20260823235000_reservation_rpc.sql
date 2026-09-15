-- ============================================================
-- Reservations: atomic RPC functions
-- ============================================================

-- create_reservation(p_book_id, p_member_id)
--   p_member_id is optional. When NULL the function uses the member record
--   that belongs to the calling user (self-service for students/faculty).
--   Staff/librarian/admin can supply any member's id.
--
-- Business rules enforced:
--   1. Caller must be authenticated.
--   2. Target member must be active and not expired.
--   3. No existing active reservation for the same member+book.
--   4. No active loan for the same member+book.
--   5. Returns the new reservation row as jsonb.

CREATE OR REPLACE FUNCTION create_reservation(
  p_book_id   uuid,
  p_member_id uuid DEFAULT NULL
) RETURNS jsonb AS $$
DECLARE
  v_caller_id     uuid;
  v_caller_role   text;
  v_member_id     uuid;
  v_member        record;
  v_dup_count     integer;
  v_loan_count    integer;
  v_reservation   record;
BEGIN
  -- 1. Authenticated guard
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated.';
  END IF;

  SELECT role INTO v_caller_role FROM profiles WHERE id = v_caller_id;

  -- 2. Resolve member id
  IF p_member_id IS NULL THEN
    -- Self-service: caller must have a member record
    SELECT id INTO v_member_id
      FROM members
     WHERE profile_id = v_caller_id;

    IF v_member_id IS NULL THEN
      RAISE EXCEPTION 'You do not have an active library membership.';
    END IF;
  ELSE
    -- Staff/librarian/admin only
    IF v_caller_role NOT IN ('admin', 'librarian', 'staff') THEN
      RAISE EXCEPTION 'Only library staff can create reservations on behalf of another member.';
    END IF;
    v_member_id := p_member_id;
  END IF;

  -- 3. Validate member (lock the row to prevent races)
  SELECT * INTO v_member
    FROM members
   WHERE id = v_member_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found.';
  END IF;

  IF NOT v_member.is_active THEN
    RAISE EXCEPTION 'Member is inactive and cannot make reservations.';
  END IF;

  IF v_member.expiry_date IS NOT NULL AND v_member.expiry_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Membership has expired. Please renew before making a reservation.';
  END IF;

  -- 4. No duplicate active reservation for the same member + book
  SELECT count(*) INTO v_dup_count
    FROM reservations
   WHERE member_id = v_member_id
     AND book_id   = p_book_id
     AND status    = 'pending';

  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'You already have an active reservation for this book.';
  END IF;

  -- 5. No active loan for the same member + book
  SELECT count(*) INTO v_loan_count
    FROM loans     l
    JOIN book_copies bc ON bc.id = l.book_copy_id
   WHERE l.member_id = v_member_id
     AND bc.book_id  = p_book_id
     AND l.status   IN ('active', 'overdue');

  IF v_loan_count > 0 THEN
    RAISE EXCEPTION 'You already have an active loan for this book. Return it before reserving.';
  END IF;

  -- 6. Create the reservation
  INSERT INTO reservations (member_id, book_id, status)
  VALUES (v_member_id, p_book_id, 'pending')
  RETURNING * INTO v_reservation;

  RETURN to_jsonb(v_reservation);
END;
$$ LANGUAGE plpgsql SECURITY INVOKER;


-- cancel_reservation(p_reservation_id)
--   Members can cancel their own pending reservations.
--   Staff/librarian/admin can cancel any pending reservation.

CREATE OR REPLACE FUNCTION cancel_reservation(
  p_reservation_id uuid
) RETURNS void AS $$
DECLARE
  v_caller_id   uuid;
  v_caller_role text;
  v_reservation record;
  v_member_profile_id uuid;
BEGIN
  -- 1. Authenticated guard
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated.';
  END IF;

  SELECT role INTO v_caller_role FROM profiles WHERE id = v_caller_id;

  -- 2. Lock and fetch reservation
  SELECT * INTO v_reservation
    FROM reservations
   WHERE id = p_reservation_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reservation not found.';
  END IF;

  IF v_reservation.status NOT IN ('pending') THEN
    RAISE EXCEPTION 'Only pending reservations can be cancelled (current status: %).', v_reservation.status;
  END IF;

  -- 3. Authorization: member can only cancel their own reservation
  IF v_caller_role NOT IN ('admin', 'librarian', 'staff') THEN
    SELECT profile_id INTO v_member_profile_id
      FROM members
     WHERE id = v_reservation.member_id;

    IF v_member_profile_id IS DISTINCT FROM v_caller_id THEN
      RAISE EXCEPTION 'You can only cancel your own reservations.';
    END IF;
  END IF;

  -- 4. Cancel
  UPDATE reservations
     SET status     = 'cancelled',
         updated_at = now()
   WHERE id = p_reservation_id;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER;


-- Grant execute to authenticated users only
REVOKE EXECUTE ON FUNCTION create_reservation(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION cancel_reservation(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION create_reservation(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION cancel_reservation(uuid) TO authenticated;
