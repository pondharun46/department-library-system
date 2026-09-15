-- ============================================================
-- ENFORCE MEMBERSHIP BORROWING LIMITS
-- ============================================================

ALTER TABLE public.members
DROP CONSTRAINT IF EXISTS members_type_check;

ALTER TABLE public.members
ADD CONSTRAINT members_type_check
CHECK (
  membership_type IN (
    'student',
    'faculty',
    'staff',
    'hod',
    'librarian',
    'admin'
  )
);

ALTER TABLE public.members
DROP CONSTRAINT IF EXISTS members_max_books_check;

ALTER TABLE public.members
ADD CONSTRAINT members_max_books_check
CHECK (
  (membership_type = 'student' AND max_books = 2)
  OR
  (
    membership_type IN (
      'faculty',
      'staff',
      'hod',
      'librarian',
      'admin'
    )
    AND max_books = 3
  )
);

ALTER TABLE public.members
ALTER COLUMN max_books SET DEFAULT 3;