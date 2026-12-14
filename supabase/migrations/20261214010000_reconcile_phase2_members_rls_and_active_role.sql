-- ============================================================
-- Phase 2 Reconciliation:
-- 1. Require active profile (is_active = true) in current_user_has_any_role
-- 2. Restrict members write operations to active admin and librarian
-- ============================================================

BEGIN;

-- 1. Harden current_user_has_any_role(text[]) so inactive profiles are rejected
CREATE OR REPLACE FUNCTION public.current_user_has_any_role(allowed_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND is_active = true
      AND role = ANY (allowed_roles)
  );
$$;

-- 2. Restrict members write operations (INSERT, UPDATE, DELETE) to active admin/librarian
--    while keeping SELECT readable according to existing RLS policies.
DROP POLICY IF EXISTS "Library staff manage members" ON public.members;
DROP POLICY IF EXISTS "Members write restricted to admin and librarian" ON public.members;
DROP POLICY IF EXISTS "Members insert restricted to admin and librarian" ON public.members;
DROP POLICY IF EXISTS "Members update restricted to admin and librarian" ON public.members;
DROP POLICY IF EXISTS "Members delete restricted to admin and librarian" ON public.members;

CREATE POLICY "Members insert restricted to admin and librarian"
  ON public.members
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_has_any_role(ARRAY['admin', 'librarian'])
  );

CREATE POLICY "Members update restricted to admin and librarian"
  ON public.members
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_has_any_role(ARRAY['admin', 'librarian'])
  )
  WITH CHECK (
    public.current_user_has_any_role(ARRAY['admin', 'librarian'])
  );

CREATE POLICY "Members delete restricted to admin and librarian"
  ON public.members
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_has_any_role(ARRAY['admin', 'librarian'])
  );

COMMIT;
