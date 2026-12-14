-- Member self-service renewal (P2-10).
--
-- Adds public.self_renew_book(p_loan_id uuid), the member/student/faculty
-- counterpart of the staff-only renew_book(uuid, date)
-- (20261214030000_harden_renew_book_active_profile.sql):
--   * Ownership is enforced inside the RPC: the loan's member must belong
--     to the caller (members.profile_id = auth.uid()), so a member can
--     never renew another member's loan.
--   * The caller must hold an active, unexpired library membership.
--   * The renewal limit (library_settings.max_renewals) is enforced the
--     same way as renew_book.
--   * The new due date is computed server-side as
--     GREATEST(current due date, CURRENT_DATE) + loan_duration_days, so
--     members cannot pick arbitrary far-future dates the way librarians
--     can with renew_book's custom-date parameter.
--   * Loans whose stored status is still 'active' but whose due date has
--     passed (overdue is derived client-side in this schema) can also be
--     renewed, so both 'active' and 'overdue' are accepted.
--
-- The existing staff renew_book is intentionally left untouched: staff
-- keep custom due-date selection, and members never gain access to it
-- (its admin/librarian gate is unchanged).
--
-- "My Loans" reads need no RLS change: the "Users can read own loans"
-- SELECT policy (20260823160000_create_library_core.sql) already scopes
-- loans to members.profile_id = auth.uid(), and members have no direct
-- UPDATE policy on loans, so self_renew_book remains the only write path.
--
-- Also included, defensively and idempotently:
--   * notification_settings table/columns/policies re-asserted exactly
--     as created by 20261214203802 (p2-08) and extended by
--     20261214204544 (p2-09), plus an updated_at trigger so persisted
--     user preferences maintain their timestamp automatically.
--   * the audit_logs INSERT policy broadened to include 'student':
--     20261214060000 enumerates admin/hod/librarian/staff/faculty only,
--     so createAuditLog() from a student session (self-renewal,
--     notification-preference changes) would be rejected by RLS.
--   * an index supporting the member-scoped My Loans query.
--
-- All changes are additive and idempotent. No existing migrations are
-- modified.

BEGIN;

-- ============================================================
-- 1. notification_settings (defensive re-assert; see header)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.notification_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  fine_notifications boolean NOT NULL DEFAULT true,
  due_date_reminders boolean NOT NULL DEFAULT true,
  reservation_notifications boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notification_settings
  ADD COLUMN IF NOT EXISTS fine_notifications boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS due_date_reminders boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS reservation_notifications boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own notification settings"
  ON public.notification_settings;
CREATE POLICY "Users can read own notification settings"
ON public.notification_settings FOR SELECT TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert own notification settings"
  ON public.notification_settings;
CREATE POLICY "Users can insert own notification settings"
ON public.notification_settings FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own notification settings"
  ON public.notification_settings;
CREATE POLICY "Users can update own notification settings"
ON public.notification_settings FOR UPDATE TO authenticated
USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP TRIGGER IF EXISTS notification_settings_updated_at
  ON public.notification_settings;

CREATE TRIGGER notification_settings_updated_at
  BEFORE UPDATE ON public.notification_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_library_updated_at();

-- ============================================================
-- 2. Audit log INSERT policy: include students (self-service)
-- ============================================================

DROP POLICY IF EXISTS "Authenticated users can insert audit logs"
  ON public.audit_logs;

CREATE POLICY "Authenticated users can insert audit logs"
  ON public.audit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role IN ('admin', 'hod', 'librarian', 'staff', 'faculty', 'student')
    )
  );

-- ============================================================
-- 3. My Loans query index
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_loans_member_status_due_date
  ON public.loans (member_id, status, due_date);

-- ============================================================
-- 4. self_renew_book(p_loan_id uuid)
-- ============================================================

CREATE OR REPLACE FUNCTION public.self_renew_book(
  p_loan_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','pg_catalog'
AS $function$
DECLARE
  v_caller_id uuid;
  v_member members%ROWTYPE;
  v_loan loans%ROWTYPE;
  v_max_renewals integer;
  v_loan_duration_days integer;
  v_new_due_date date;
BEGIN
  v_caller_id := auth.uid();

  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- The caller must own an active, unexpired membership. The membership
  -- is resolved from auth.uid() only -- never from client input -- so a
  -- member can only ever act on their own loans.
  SELECT *
  INTO v_member
  FROM public.members m
  WHERE m.profile_id = v_caller_id
    AND m.is_active = true
    AND (m.expiry_date IS NULL OR m.expiry_date >= CURRENT_DATE);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You do not have an active library membership.';
  END IF;

  SELECT max_renewals, loan_duration_days
  INTO v_max_renewals, v_loan_duration_days
  FROM public.library_settings
  WHERE id = 1;

  IF v_max_renewals IS NULL OR v_max_renewals < 0
     OR v_loan_duration_days IS NULL OR v_loan_duration_days <= 0 THEN
    RAISE EXCEPTION 'Invalid library renewal settings.';
  END IF;

  SELECT *
  INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found.';
  END IF;

  IF v_loan.member_id <> v_member.id THEN
    RAISE EXCEPTION 'You can only renew your own loans.';
  END IF;

  IF v_loan.status NOT IN ('active', 'overdue') THEN
    RAISE EXCEPTION 'Only active loans can be renewed.';
  END IF;

  IF v_loan.renewal_count >= v_max_renewals THEN
    RAISE EXCEPTION 'Maximum renewal limit reached.';
  END IF;

  -- Server-computed extension (days, not a client-supplied date):
  -- extend from the later of the current due date and today, so the new
  -- due date is always strictly in the future and at most one
  -- loan_duration_days period beyond that anchor.
  v_new_due_date := GREATEST(v_loan.due_date::date, CURRENT_DATE)
    + v_loan_duration_days;

  UPDATE public.loans
  SET
    due_date = v_new_due_date::timestamptz,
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

REVOKE EXECUTE ON FUNCTION public.self_renew_book(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.self_renew_book(uuid) TO authenticated;

COMMIT;
