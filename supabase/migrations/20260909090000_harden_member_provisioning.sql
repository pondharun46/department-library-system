/*
  Member Module security hardening

  Goals:
  1. Mark accounts provisioned through the Administrator Member Module.
  2. Record which Administrator provisioned the account.
  3. Enforce a maximum of exactly one Administrator.
  4. Prevent the sole Administrator from being deactivated.
  5. Prevent the sole Administrator from being demoted.
  6. Preserve existing valid members by marking them as provisioned.
*/

-- ============================================================
-- 1. PROVISIONING COLUMNS
-- ============================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS provisioned_by_admin_id uuid
    REFERENCES public.profiles(id)
    ON DELETE RESTRICT;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS provisioned_at timestamptz;

COMMENT ON COLUMN public.profiles.provisioned_by_admin_id IS
  'Administrator profile that provisioned this account through the Member Module.';

COMMENT ON COLUMN public.profiles.provisioned_at IS
  'Timestamp when this account was provisioned through the Member Module.';


-- ============================================================
-- 2. EXACTLY ONE ADMINISTRATOR
-- ============================================================

/*
  The unique partial index guarantees that the database can never
  contain two Administrator profiles.

  The existing Administrator remains the one Administrator.
*/
CREATE UNIQUE INDEX IF NOT EXISTS
  idx_profiles_single_administrator
ON public.profiles (role)
WHERE role = 'admin';


-- ============================================================
-- 3. IDENTIFY THE EXISTING ADMINISTRATOR
-- ============================================================

DO $$
DECLARE
  administrator_id uuid;
BEGIN
  SELECT id
  INTO administrator_id
  FROM public.profiles
  WHERE role = 'admin'
  LIMIT 1;

  IF administrator_id IS NULL THEN
    RAISE EXCEPTION
      'Security hardening failed: no Administrator profile exists.';
  END IF;

  /*
    Existing non-admin accounts that already have a valid library
    membership are considered existing managed members.

    This preserves existing working accounts while preventing
    profiles without memberships from being treated as provisioned.
  */
  UPDATE public.profiles p
  SET
    provisioned_by_admin_id = administrator_id,
    provisioned_at = COALESCE(p.provisioned_at, p.created_at)
  WHERE p.role <> 'admin'
    AND p.provisioned_by_admin_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.profile_id = p.id
    );

  /*
    The Administrator itself is intentionally not marked as
    provisioned through Add Member.
  */
END;
$$;


-- ============================================================
-- 4. PROTECT THE SOLE ADMINISTRATOR
-- ============================================================

CREATE OR REPLACE FUNCTION public.protect_sole_administrator()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  /*
    Never allow the only Administrator to be deactivated.
  */
  IF OLD.role = 'admin'
     AND NEW.role = 'admin'
     AND OLD.is_active = true
     AND NEW.is_active = false
  THEN
    RAISE EXCEPTION
      'The sole Administrator cannot be deactivated.';
  END IF;

  /*
    Never allow the only Administrator to be demoted.
  */
  IF OLD.role = 'admin'
     AND NEW.role <> 'admin'
  THEN
    RAISE EXCEPTION
      'The sole Administrator cannot be demoted.';
  END IF;

  RETURN NEW;
END;
$$;


DROP TRIGGER IF EXISTS
  protect_sole_administrator_trigger
ON public.profiles;

CREATE TRIGGER protect_sole_administrator_trigger
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.protect_sole_administrator();


-- ============================================================
-- 5. PREVENT DELETING THE SOLE ADMINISTRATOR PROFILE
-- ============================================================

CREATE OR REPLACE FUNCTION public.prevent_administrator_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.role = 'admin' THEN
    RAISE EXCEPTION
      'The sole Administrator cannot be deleted.';
  END IF;

  RETURN OLD;
END;
$$;


DROP TRIGGER IF EXISTS
  prevent_administrator_delete_trigger
ON public.profiles;

CREATE TRIGGER prevent_administrator_delete_trigger
BEFORE DELETE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_administrator_delete();


-- ============================================================
-- 6. PROVISIONING CONSISTENCY
-- ============================================================

/*
  If an account is marked as provisioned by an Administrator,
  the provisioning Administrator must actually be an Administrator.
*/
CREATE OR REPLACE FUNCTION public.validate_profile_provisioning()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.provisioned_by_admin_id IS NOT NULL THEN

    IF NOT EXISTS (
      SELECT 1
      FROM public.profiles admin_profile
      WHERE admin_profile.id = NEW.provisioned_by_admin_id
        AND admin_profile.role = 'admin'
        AND admin_profile.is_active = true
    ) THEN
      RAISE EXCEPTION
        'Invalid provisioning Administrator.';
    END IF;

    IF NEW.provisioned_at IS NULL THEN
      NEW.provisioned_at := now();
    END IF;

  END IF;

  RETURN NEW;
END;
$$;


DROP TRIGGER IF EXISTS
  validate_profile_provisioning_trigger
ON public.profiles;

CREATE TRIGGER validate_profile_provisioning_trigger
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.validate_profile_provisioning();


-- ============================================================
-- 7. SECURITY DOCUMENTATION
-- ============================================================

COMMENT ON INDEX idx_profiles_single_administrator IS
  'Database guarantee that no more than one Administrator profile can exist.';