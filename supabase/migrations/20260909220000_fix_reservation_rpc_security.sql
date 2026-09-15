/*
  Fix reservation RPC security.

  create_reservation() needs to resolve the caller's own
  library membership even when the caller is a student.

  SECURITY DEFINER makes the function execute with the
  function owner's database privileges, allowing its
  internal membership lookup to work correctly while
  the function itself continues to enforce role rules.
*/

ALTER FUNCTION public.create_reservation(uuid, uuid)
  SECURITY DEFINER;

ALTER FUNCTION public.create_reservation(uuid, uuid)
  SET search_path = public, pg_temp;
