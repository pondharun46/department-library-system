-- Add a read-only RPC returning the caller's own queue position per book.
-- Positions are computed over ALL pending reservations for each book (global
-- queue ordered by reserved_at, created_at, id), matching the Librarian's
-- Reservation Queue. Only rows belonging to the authenticated caller are
-- returned, so no other member's name or ID is exposed to self-service users.
-- Granted to authenticated only; table RLS policies and role permissions are
-- left unchanged.

CREATE OR REPLACE FUNCTION public.get_my_reservation_queue_positions()
RETURNS TABLE (book_id uuid, queue_position integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
BEGIN
  RETURN QUERY
  WITH ranked AS (
    SELECT r.id,
           r.member_id,
           r.book_id,
           row_number() OVER (
             PARTITION BY r.book_id
             ORDER BY r.reserved_at ASC, r.created_at ASC, r.id ASC
           ) AS queue_position
      FROM public.reservations r
     WHERE r.status = 'pending'
  )
  SELECT r.book_id,
         r.queue_position
    FROM ranked r
    JOIN public.members m ON m.id = r.member_id
   WHERE m.profile_id = auth.uid();
END;
$function$;

REVOKE EXECUTE
ON FUNCTION public.get_my_reservation_queue_positions()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE
ON FUNCTION public.get_my_reservation_queue_positions()
TO authenticated;
