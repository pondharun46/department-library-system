-- SEC-002: remove broad client execution grants from application functions.
-- Existing React RPC callers are explicitly granted to authenticated only.
-- Maintenance routines remain server-side. This migration changes privileges
-- only; it does not alter function bodies, triggers, tables, policies, or rows.

BEGIN;

-- Prevent future functions created by postgres in public from inheriting
-- broad EXECUTE grants. New client-facing RPCs must be granted explicitly.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Remove default and previously explicit API grants from project functions.
REVOKE EXECUTE ON FUNCTION public.allocate_next_cb_book_code()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.bulk_import_books(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.cancel_reservation(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.create_reservation(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.current_user_department()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.current_user_has_any_role(text[])
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.delete_book_with_history(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.expire_reservations()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.generate_book_code()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.get_my_reservations()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.handle_library_updated_at()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.handle_new_user()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.handle_updated_at()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.issue_book(uuid, uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.notify_library_staff_on_loan_change()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.prevent_administrator_delete()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.prevent_profile_privilege_changes()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.protect_sole_administrator()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.renew_book(uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.return_book(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.return_book_with_condition(uuid, uuid, text, text, numeric)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.send_due_date_reminders()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.sync_overdue_fines()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.test_bulk_import_rpc()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.validate_profile_provisioning()
  FROM PUBLIC, anon, authenticated, service_role;

-- RLS helper functions required by authenticated policies.
GRANT EXECUTE ON FUNCTION public.current_user_department()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_has_any_role(text[])
  TO authenticated;

-- RPCs currently called by the React application.
GRANT EXECUTE ON FUNCTION public.issue_book(uuid, uuid, date)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.renew_book(uuid, date)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.return_book(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.return_book_with_condition(uuid, uuid, text, text, numeric)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_reservation(uuid, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_reservation(uuid)
  TO authenticated;

-- The overdue fine routine is used by a trusted scheduled/backend process.
-- It remains server-only; pg_cron executes its scheduled command as postgres.
GRANT EXECUTE ON FUNCTION public.sync_overdue_fines()
  TO service_role;

-- These are intentionally not exposed to browser roles:
--   expire_reservations()        (pg_cron runs as postgres)
--   send_due_date_reminders()    (pg_cron runs as postgres)
--   get_my_reservations()        (no current React RPC caller)
--   handle_new_user()            (no current trigger or application caller)
--   bulk_import_books(jsonb)     (book-import UI is not integrated)
--   allocate_next_cb_book_code() (internal allocator for bulk_import_books)
--   delete_book_with_history()   (no current React RPC caller)
--   test_bulk_import_rpc()       (development-only test helper)
-- Trigger functions remain attached to their existing triggers. PostgreSQL
-- requires EXECUTE when a trigger is created; the function owner retains its
-- implicit privilege, and trigger execution uses the trigger's function owner
-- when the function is SECURITY DEFINER.

COMMIT;
