-- Remove Staff from catalog management.
-- Staff can still read books, copies, and book-author relationships.

-- ============================================================
-- BOOKS
-- ============================================================

DROP POLICY IF EXISTS "Library staff manage books"
ON books;

CREATE POLICY "Librarian and admin manage books"
ON books
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'librarian')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'librarian')
  )
);


-- ============================================================
-- BOOK COPIES
-- ============================================================

DROP POLICY IF EXISTS "Library staff manage book copies"
ON book_copies;

CREATE POLICY "Librarian and admin manage book copies"
ON book_copies
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'librarian')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'librarian')
  )
);


-- ============================================================
-- BOOK AUTHORS
-- ============================================================

DROP POLICY IF EXISTS "Library staff manage book authors"
ON book_authors;

CREATE POLICY "Librarian and admin manage book authors"
ON book_authors
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'librarian')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'librarian')
  )
);