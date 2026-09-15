-- ============================================================
-- NORMALIZE EXISTING MEMBERSHIP BORROWING LIMITS
-- ============================================================

UPDATE public.members
SET max_books = 2
WHERE membership_type = 'student';

UPDATE public.members
SET max_books = 3
WHERE membership_type IN (
  'faculty',
  'staff',
  'hod',
  'librarian',
  'admin'
);