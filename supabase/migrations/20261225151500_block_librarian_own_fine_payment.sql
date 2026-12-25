-- Block librarians from marking their own fine as paid.
-- Admin and staff may still update any fine. A librarian may update
-- any fine except one that belongs to their own member record.

DROP POLICY IF EXISTS "Library staff manage fines" ON fines;

CREATE POLICY "Library staff manage fines"
ON fines FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'librarian', 'staff')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'librarian', 'staff')
      AND NOT (
        p.role = 'librarian'
        AND EXISTS (
          SELECT 1
          FROM members m
          WHERE m.id = fines.member_id
            AND m.profile_id = auth.uid()
        )
      )
  )
);
