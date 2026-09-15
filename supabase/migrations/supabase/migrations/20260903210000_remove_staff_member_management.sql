-- Remove Staff from member management.
-- Staff must not create, update, or delete library memberships.

DROP POLICY IF EXISTS "Library staff manage members"
ON members;

CREATE POLICY "Librarian and admin manage members"
ON members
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
