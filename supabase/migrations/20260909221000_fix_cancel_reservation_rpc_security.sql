/*
  Fix reservation cancellation RPC security.

  The function must be able to see the reservation row
  when a student cancels their own reservation, while
  the function's existing authorization checks remain
  responsible for deciding who may cancel it.
*/

ALTER FUNCTION public.cancel_reservation(uuid)
  SECURITY DEFINER;

ALTER FUNCTION public.cancel_reservation(uuid)
  SET search_path = public, pg_temp;
