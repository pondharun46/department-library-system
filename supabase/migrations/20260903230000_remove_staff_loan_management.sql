-- Remove Staff from direct loan management.
-- Issue/Return must go through the protected circulation RPCs.

DROP POLICY IF EXISTS "Library staff manage loans"
ON loans;

CREATE POLICY "Librarian and admin manage loans"
ON loans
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
