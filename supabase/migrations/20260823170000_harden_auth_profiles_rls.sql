-- ============================================================
-- Authentication and profile RLS hardening
-- ============================================================

-- Read the caller's profile without recursively evaluating policies on
-- profiles. These helpers are deliberately narrow: they only expose the
-- caller's own authorization attributes and are executable by authenticated
-- users because RLS policies depend on them.
CREATE OR REPLACE FUNCTION public.current_user_has_any_role(allowed_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.role = ANY(allowed_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_department()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT profile.department
  FROM public.profiles AS profile
  WHERE profile.id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.current_user_has_any_role(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_user_department() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_has_any_role(text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_department() TO authenticated;

-- Do not accept a role from caller-controlled signup metadata. Existing demo
-- users keep their roles because their seed migration updates their profiles
-- before this forward-only hardening migration is applied.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, is_active)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    'student',
    true
  );
  RETURN NEW;
END;
$$;

-- RLS cannot compare OLD and NEW column values. This trigger retains normal
-- self-service profile edits while preventing non-admins from changing
-- authorization-sensitive fields. Department is included because it defines
-- the scope of HOD profile access.
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND NOT public.current_user_has_any_role(ARRAY['admin'])
     AND (
       NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.department IS DISTINCT FROM OLD.department
     ) THEN
    RAISE EXCEPTION 'Only administrators can change profile role, active status, or department.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_profile_privilege_changes() FROM PUBLIC;

DROP TRIGGER IF EXISTS prevent_profile_privilege_changes ON public.profiles;
CREATE TRIGGER prevent_profile_privilege_changes
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_privilege_changes();

-- Ensure email identity is unique at the database layer. The migration checks
-- the actual constraint shape before adding one, so a prior equivalent unique
-- constraint is not duplicated.
DO $$
DECLARE
  email_attnum smallint;
BEGIN
  SELECT attnum
  INTO email_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.profiles'::regclass
    AND attname = 'email'
    AND NOT attisdropped;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'u'
      AND conkey = ARRAY[email_attnum]::smallint[]
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_email_unique UNIQUE (email);
  END IF;
END;
$$;

-- Replace self-referential profile policies with helper-based policies. This
-- preserves the existing access model while avoiding recursive RLS evaluation.
DROP POLICY IF EXISTS "Admin can read all profiles" ON public.profiles;
DROP POLICY IF EXISTS "HOD can read department profiles" ON public.profiles;
DROP POLICY IF EXISTS "Librarian can read all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Staff can read all profiles" ON public.profiles;

CREATE POLICY "Privileged library roles can read all profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.current_user_has_any_role(ARRAY['admin', 'librarian', 'staff']));

CREATE POLICY "HOD can read department profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    public.current_user_has_any_role(ARRAY['hod'])
    AND department = public.current_user_department()
  );

DROP POLICY IF EXISTS "Admin can update any profile" ON public.profiles;
CREATE POLICY "Admin can update any profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.current_user_has_any_role(ARRAY['admin']))
  WITH CHECK (public.current_user_has_any_role(ARRAY['admin']));

-- This policy previously queried profiles directly. Reusing the helper keeps
-- the role check independent of profile RLS evaluation.
DROP POLICY IF EXISTS "Admin can read all audit logs" ON public.audit_logs;
CREATE POLICY "Admin can read all audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.current_user_has_any_role(ARRAY['admin']));
