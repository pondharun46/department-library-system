-- Due-date reminders (P2-08).
--
-- Implements public.send_due_date_reminders(), which the application and
-- SEC-002 (20261205055751) already anticipated but which was never created
-- in any migration:
--   * 'due_soon' warning when a loan's due date falls within
--     library_settings.reminder_days_before_due days (at most once per
--     loan per day).
--   * one-time 'overdue' warning the first time a loan is past due
--     (at most once per loan, ever).
-- Dedupe is enforced by querying notifications.metadata, so re-running
-- the job (or pg_cron retrying) never duplicates a notice. Members who
-- opted out via notification_settings.due_date_reminders = false are
-- skipped. The job runs daily via pg_cron as the postgres role; browser
-- roles cannot execute it (consistent with SEC-002).
--
-- notifications.metadata and the notification_settings table are created
-- additively/idempotently: return_book_with_condition already reads
-- notification_settings.fine_notifications (defaulting gracefully when
-- no row exists), but no migration ever created the table.
--
-- No existing migrations are modified.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.notification_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  fine_notifications boolean NOT NULL DEFAULT true,
  due_date_reminders boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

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

CREATE INDEX IF NOT EXISTS idx_notifications_reminder_dedupe
  ON public.notifications (
    (metadata ->> 'loan_id'),
    (metadata ->> 'reminder_kind')
  );

CREATE OR REPLACE FUNCTION public.send_due_date_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
  v_reminder_days integer;
  v_sent_count integer := 0;
  r record;
BEGIN
  SELECT reminder_days_before_due
  INTO v_reminder_days
  FROM public.library_settings
  WHERE id = 1;

  IF NOT FOUND OR v_reminder_days IS NULL THEN
    RAISE EXCEPTION 'Library settings are not configured.';
  END IF;

  -- Upcoming due dates within the reminder window (once per day).
  FOR r IN
    SELECT
      l.id AS loan_id,
      l.due_date::date AS due_date,
      m.profile_id AS user_id,
      b.title AS book_title
    FROM public.loans l
    JOIN public.members m ON m.id = l.member_id
    JOIN public.book_copies bc ON bc.id = l.book_copy_id
    JOIN public.books b ON b.id = bc.book_id
    WHERE l.status = 'active'
      AND l.due_date::date BETWEEN CURRENT_DATE
        AND CURRENT_DATE + v_reminder_days
      AND NOT EXISTS (
        SELECT 1 FROM public.notification_settings ns
        WHERE ns.user_id = m.profile_id
          AND ns.due_date_reminders = false
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.user_id = m.profile_id
          AND n.metadata ->> 'loan_id' = l.id::text
          AND n.metadata ->> 'reminder_kind' = 'due_soon'
          AND n.created_at::date = CURRENT_DATE
      )
  LOOP
    INSERT INTO public.notifications (
      user_id, title, message, type, is_read, metadata
    )
    VALUES (
      r.user_id,
      'Book due soon',
      format(
        '"%s" is due on %s. Please return or renew it in time.',
        r.book_title, r.due_date
      ),
      'warning',
      false,
      jsonb_build_object(
        'loan_id', r.loan_id,
        'reminder_kind', 'due_soon',
        'due_date', r.due_date
      )
    );
    v_sent_count := v_sent_count + 1;
  END LOOP;

  -- One-time overdue notice, the first run after the due date passes.
  FOR r IN
    SELECT
      l.id AS loan_id,
      l.due_date::date AS due_date,
      m.profile_id AS user_id,
      b.title AS book_title
    FROM public.loans l
    JOIN public.members m ON m.id = l.member_id
    JOIN public.book_copies bc ON bc.id = l.book_copy_id
    JOIN public.books b ON b.id = bc.book_id
    WHERE l.status IN ('active', 'overdue')
      AND l.due_date::date < CURRENT_DATE
      AND NOT EXISTS (
        SELECT 1 FROM public.notification_settings ns
        WHERE ns.user_id = m.profile_id
          AND ns.due_date_reminders = false
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.user_id = m.profile_id
          AND n.metadata ->> 'loan_id' = l.id::text
          AND n.metadata ->> 'reminder_kind' = 'overdue'
      )
  LOOP
    INSERT INTO public.notifications (
      user_id, title, message, type, is_read, metadata
    )
    VALUES (
      r.user_id,
      'Book overdue',
      format(
        '"%s" was due on %s and is now overdue. Please return it as soon as possible.',
        r.book_title, r.due_date
      ),
      'error',
      false,
      jsonb_build_object(
        'loan_id', r.loan_id,
        'reminder_kind', 'overdue',
        'due_date', r.due_date
      )
    );
    v_sent_count := v_sent_count + 1;
  END LOOP;

  RETURN v_sent_count;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.send_due_date_reminders()
  FROM PUBLIC, anon, authenticated, service_role;

DO $$
BEGIN
  PERFORM cron.unschedule('send-due-date-reminders')
  WHERE EXISTS (
    SELECT 1 FROM cron.job WHERE jobname = 'send-due-date-reminders'
  );

  PERFORM cron.schedule(
    'send-due-date-reminders',
    '0 9 * * *',
    $$ SELECT public.send_due_date_reminders(); $$
  );
END $$;

COMMIT;

