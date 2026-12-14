-- Phase 2 follow-up: add INSERT policy on public.audit_logs.
--
-- Existing migration 20260823170000_harden_auth_profiles_rls.sql creates a
-- SELECT policy restricting audit log reads to admin only. No INSERT policy
-- exists, so createAuditLog() would be blocked by RLS for every role.
--
-- This migration adds an idempotent INSERT policy allowing any active
-- authenticated user (admin, hod, librarian, staff, faculty) to insert
-- rows where user_id = auth.uid(). The table remains append-only: no
-- UPDATE or DELETE policies are added, and SELECT remains admin-only.
-- No existing migrations are edited or renamed.
BEGIN;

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
        AND p.role IN ('admin', 'hod', 'librarian', 'staff', 'faculty')
    )
  );

COMMIT;
