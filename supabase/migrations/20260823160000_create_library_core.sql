-- ============================================================
-- Department Library Management System
-- Core Library Database
-- ============================================================

-- ============================================================
-- 1. DEPARTMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  code text NOT NULL UNIQUE,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- 2. CATEGORIES
-- ============================================================

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- 3. AUTHORS
-- ============================================================

CREATE TABLE IF NOT EXISTS authors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  bio text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- 4. BOOKS
-- ============================================================

CREATE TABLE IF NOT EXISTS books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  isbn text UNIQUE,
  title text NOT NULL,
  subtitle text,
  description text,
  publisher text,
  publication_year integer,
  edition text,
  language text NOT NULL DEFAULT 'English',
  pages integer,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  shelf_location text,
  cover_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT books_publication_year_check
    CHECK (
      publication_year IS NULL
      OR publication_year BETWEEN 1000 AND 3000
    ),

  CONSTRAINT books_pages_check
    CHECK (
      pages IS NULL
      OR pages > 0
    )
);

-- ============================================================
-- 5. BOOK AUTHORS
-- ============================================================

CREATE TABLE IF NOT EXISTS book_authors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),

  UNIQUE(book_id, author_id)
);

-- ============================================================
-- 6. BOOK COPIES
-- ============================================================

CREATE TABLE IF NOT EXISTS book_copies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  accession_number text NOT NULL UNIQUE,
  barcode text UNIQUE,
  status text NOT NULL DEFAULT 'available',
  condition text NOT NULL DEFAULT 'good',
  location text,
  acquired_date date DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT book_copies_status_check
    CHECK (
      status IN (
        'available',
        'issued',
        'reserved',
        'lost',
        'damaged',
        'maintenance'
      )
    ),

  CONSTRAINT book_copies_condition_check
    CHECK (
      condition IN (
        'new',
        'good',
        'fair',
        'damaged'
      )
    )
);

-- ============================================================
-- 7. LIBRARY MEMBERS
-- ============================================================

CREATE TABLE IF NOT EXISTS members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  member_code text NOT NULL UNIQUE,
  membership_type text NOT NULL,
  max_books integer NOT NULL DEFAULT 3,
  membership_date date NOT NULL DEFAULT CURRENT_DATE,
  expiry_date date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT members_type_check
    CHECK (
      membership_type IN (
        'student',
        'faculty',
        'staff'
      )
    ),

  CONSTRAINT members_max_books_check
    CHECK (max_books > 0),

  CONSTRAINT members_dates_check
    CHECK (
      expiry_date IS NULL
      OR expiry_date >= membership_date
    )
);

-- ============================================================
-- 8. LOANS
-- ============================================================

CREATE TABLE IF NOT EXISTS loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE RESTRICT,
  book_copy_id uuid NOT NULL REFERENCES book_copies(id) ON DELETE RESTRICT,
  issued_by uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  issued_at timestamptz NOT NULL DEFAULT now(),
  due_date timestamptz NOT NULL,
  returned_at timestamptz,
  returned_to uuid REFERENCES profiles(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active',
  renewal_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT loans_status_check
    CHECK (
      status IN (
        'active',
        'returned',
        'overdue',
        'lost'
      )
    ),

  CONSTRAINT loans_renewal_check
    CHECK (renewal_count >= 0),

  CONSTRAINT loans_return_check
    CHECK (
      returned_at IS NULL
      OR returned_at >= issued_at
    )
);

-- Prevent the same physical copy from having multiple active loans.
CREATE UNIQUE INDEX IF NOT EXISTS one_active_loan_per_copy
ON loans(book_copy_id)
WHERE status IN ('active', 'overdue');

-- ============================================================
-- 9. RESERVATIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  reserved_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT reservations_status_check
    CHECK (
      status IN (
        'pending',
        'fulfilled',
        'cancelled',
        'expired'
      )
    )
);

-- ============================================================
-- 10. FINES
-- ============================================================

CREATE TABLE IF NOT EXISTS fines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  amount numeric(10,2) NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT fines_amount_check
    CHECK (amount >= 0),

  CONSTRAINT fines_status_check
    CHECK (
      status IN (
        'pending',
        'paid',
        'waived'
      )
    )
);

-- ============================================================
-- 11. NOTIFICATIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  type text NOT NULL DEFAULT 'info',
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT notifications_type_check
    CHECK (
      type IN (
        'info',
        'success',
        'warning',
        'error'
      )
    )
);

-- ============================================================
-- 12. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_books_title
ON books(title);

CREATE INDEX IF NOT EXISTS idx_books_isbn
ON books(isbn);

CREATE INDEX IF NOT EXISTS idx_books_category
ON books(category_id);

CREATE INDEX IF NOT EXISTS idx_book_authors_book
ON book_authors(book_id);

CREATE INDEX IF NOT EXISTS idx_book_authors_author
ON book_authors(author_id);

CREATE INDEX IF NOT EXISTS idx_book_copies_book
ON book_copies(book_id);

CREATE INDEX IF NOT EXISTS idx_book_copies_status
ON book_copies(status);

CREATE INDEX IF NOT EXISTS idx_members_profile
ON members(profile_id);

CREATE INDEX IF NOT EXISTS idx_loans_member
ON loans(member_id);

CREATE INDEX IF NOT EXISTS idx_loans_copy
ON loans(book_copy_id);

CREATE INDEX IF NOT EXISTS idx_loans_status
ON loans(status);

CREATE INDEX IF NOT EXISTS idx_loans_due_date
ON loans(due_date);

CREATE INDEX IF NOT EXISTS idx_reservations_member
ON reservations(member_id);

CREATE INDEX IF NOT EXISTS idx_reservations_book
ON reservations(book_id);

CREATE INDEX IF NOT EXISTS idx_reservations_status
ON reservations(status);

CREATE INDEX IF NOT EXISTS idx_fines_member
ON fines(member_id);

CREATE INDEX IF NOT EXISTS idx_fines_status
ON fines(status);

CREATE INDEX IF NOT EXISTS idx_notifications_user
ON notifications(user_id);

CREATE INDEX IF NOT EXISTS idx_notifications_unread
ON notifications(user_id, is_read);

-- ============================================================
-- 13. UPDATED_AT FUNCTION
-- ============================================================

CREATE OR REPLACE FUNCTION handle_library_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- 14. UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS departments_updated_at ON departments;
CREATE TRIGGER departments_updated_at
  BEFORE UPDATE ON departments
  FOR EACH ROW
  EXECUTE FUNCTION handle_library_updated_at();

DROP TRIGGER IF EXISTS categories_updated_at ON categories;
CREATE TRIGGER categories_updated_at
  BEFORE UPDATE ON categories
  FOR EACH ROW
  EXECUTE FUNCTION handle_library_updated_at();

DROP TRIGGER IF EXISTS authors_updated_at ON authors;
CREATE TRIGGER authors_updated_at
  BEFORE UPDATE ON authors
  FOR EACH ROW
  EXECUTE FUNCTION handle_library_updated_at();

DROP TRIGGER IF EXISTS books_updated_at ON books;
CREATE TRIGGER books_updated_at
  BEFORE UPDATE ON books
  FOR EACH ROW
  EXECUTE FUNCTION handle_library_updated_at();

DROP TRIGGER IF EXISTS book_copies_updated_at ON book_copies;
CREATE TRIGGER book_copies_updated_at
  BEFORE UPDATE ON book_copies
  FOR EACH ROW
  EXECUTE FUNCTION handle_library_updated_at();

DROP TRIGGER IF EXISTS members_updated_at ON members;
CREATE TRIGGER members_updated_at
  BEFORE UPDATE ON members
  FOR EACH ROW
  EXECUTE FUNCTION handle_library_updated_at();

DROP TRIGGER IF EXISTS loans_updated_at ON loans;
CREATE TRIGGER loans_updated_at
  BEFORE UPDATE ON loans
  FOR EACH ROW
  EXECUTE FUNCTION handle_library_updated_at();

DROP TRIGGER IF EXISTS reservations_updated_at ON reservations;
CREATE TRIGGER reservations_updated_at
  BEFORE UPDATE ON reservations
  FOR EACH ROW
  EXECUTE FUNCTION handle_library_updated_at();

DROP TRIGGER IF EXISTS fines_updated_at ON fines;
CREATE TRIGGER fines_updated_at
  BEFORE UPDATE ON fines
  FOR EACH ROW
  EXECUTE FUNCTION handle_library_updated_at();

-- ============================================================
-- 15. SEED ROLES
-- ============================================================

INSERT INTO roles (name, description)
VALUES
  ('admin', 'Full system administrator'),
  ('hod', 'Head of Department'),
  ('librarian', 'Library administrator and librarian'),
  ('staff', 'Library support staff'),
  ('faculty', 'Faculty library member'),
  ('student', 'Student library member')
ON CONFLICT (name) DO NOTHING;

-- ============================================================
-- 16. SEED DEPARTMENTS
-- ============================================================

INSERT INTO departments (name, code, description)
VALUES
  ('Computer Science', 'CSE', 'Computer Science and Engineering'),
  ('Information Technology', 'IT', 'Information Technology'),
  ('Electronics', 'ECE', 'Electronics and Communication'),
  ('Mechanical Engineering', 'MECH', 'Mechanical Engineering'),
  ('Civil Engineering', 'CIVIL', 'Civil Engineering'),
  ('Management', 'MBA', 'Management Studies')
ON CONFLICT (code) DO NOTHING;

-- ============================================================
-- 17. ENABLE RLS
-- ============================================================

ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE books ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_copies ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE fines ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 18. DEPARTMENT POLICIES
-- ============================================================

DROP POLICY IF EXISTS "Authenticated users can read departments" ON departments;
CREATE POLICY "Authenticated users can read departments"
ON departments FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Admin can manage departments" ON departments;
CREATE POLICY "Admin can manage departments"
ON departments FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role = 'admin'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role = 'admin'
  )
);

-- ============================================================
-- 19. CATALOG POLICIES
-- ============================================================

DROP POLICY IF EXISTS "Authenticated users can read categories" ON categories;
CREATE POLICY "Authenticated users can read categories"
ON categories FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Library staff manage categories" ON categories;
CREATE POLICY "Library staff manage categories"
ON categories FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian')
  )
);

DROP POLICY IF EXISTS "Authenticated users can read authors" ON authors;
CREATE POLICY "Authenticated users can read authors"
ON authors FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Library staff manage authors" ON authors;
CREATE POLICY "Library staff manage authors"
ON authors FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian')
  )
);

DROP POLICY IF EXISTS "Authenticated users can read books" ON books;
CREATE POLICY "Authenticated users can read books"
ON books FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Library staff manage books" ON books;
CREATE POLICY "Library staff manage books"
ON books FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
);

DROP POLICY IF EXISTS "Authenticated users can read book authors" ON book_authors;
CREATE POLICY "Authenticated users can read book authors"
ON book_authors FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Library staff manage book authors" ON book_authors;
CREATE POLICY "Library staff manage book authors"
ON book_authors FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
);

DROP POLICY IF EXISTS "Authenticated users can read book copies" ON book_copies;
CREATE POLICY "Authenticated users can read book copies"
ON book_copies FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Library staff manage book copies" ON book_copies;
CREATE POLICY "Library staff manage book copies"
ON book_copies FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
);

-- ============================================================
-- 20. MEMBER POLICIES
-- ============================================================

DROP POLICY IF EXISTS "Users can read own member record" ON members;
CREATE POLICY "Users can read own member record"
ON members FOR SELECT
TO authenticated
USING (
  profile_id = auth.uid()
);

DROP POLICY IF EXISTS "Library staff can read members" ON members;
CREATE POLICY "Library staff can read members"
ON members FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','hod','librarian','staff')
  )
);

DROP POLICY IF EXISTS "Library staff manage members" ON members;
CREATE POLICY "Library staff manage members"
ON members FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
);

-- ============================================================
-- 21. LOAN POLICIES
-- ============================================================

DROP POLICY IF EXISTS "Users can read own loans" ON loans;
CREATE POLICY "Users can read own loans"
ON loans FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM members m
    WHERE m.id = loans.member_id
    AND m.profile_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Library staff can read loans" ON loans;
CREATE POLICY "Library staff can read loans"
ON loans FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','hod','librarian','staff')
  )
);

DROP POLICY IF EXISTS "Library staff manage loans" ON loans;
CREATE POLICY "Library staff manage loans"
ON loans FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
);

-- ============================================================
-- 22. RESERVATION POLICIES
-- ============================================================

DROP POLICY IF EXISTS "Users can read own reservations" ON reservations;
CREATE POLICY "Users can read own reservations"
ON reservations FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM members m
    WHERE m.id = reservations.member_id
    AND m.profile_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Users can create own reservations" ON reservations;
CREATE POLICY "Users can create own reservations"
ON reservations FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM members m
    WHERE m.id = reservations.member_id
    AND m.profile_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Library staff manage reservations" ON reservations;
CREATE POLICY "Library staff manage reservations"
ON reservations FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
);

-- ============================================================
-- 23. FINE POLICIES
-- ============================================================

DROP POLICY IF EXISTS "Users can read own fines" ON fines;
CREATE POLICY "Users can read own fines"
ON fines FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM members m
    WHERE m.id = fines.member_id
    AND m.profile_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Library staff read all fines" ON fines;
CREATE POLICY "Library staff read all fines"
ON fines FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','hod','librarian','staff')
  )
);

DROP POLICY IF EXISTS "Library staff manage fines" ON fines;
CREATE POLICY "Library staff manage fines"
ON fines FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','librarian','staff')
  )
);

-- ============================================================
-- 24. NOTIFICATION POLICIES
-- ============================================================

DROP POLICY IF EXISTS "Users can read own notifications" ON notifications;
CREATE POLICY "Users can read own notifications"
ON notifications FOR SELECT
TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own notifications" ON notifications;
CREATE POLICY "Users can update own notifications"
ON notifications FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "System staff can create notifications" ON notifications;
CREATE POLICY "System staff can create notifications"
ON notifications FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
    AND p.role IN ('admin','hod','librarian','staff')
  )
);

-- ============================================================
-- END
-- ============================================================