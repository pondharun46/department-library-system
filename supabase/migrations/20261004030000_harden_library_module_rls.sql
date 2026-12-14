
DROP POLICY IF EXISTS "Authenticated users can delete lab manuals"
ON public.lab_manuals;

DROP POLICY IF EXISTS "Authenticated users can insert lab manuals"
ON public.lab_manuals;

DROP POLICY IF EXISTS "Authenticated users can update lab manuals"
ON public.lab_manuals;

CREATE POLICY "Librarian and admin can delete lab manuals"
ON public.lab_manuals
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

CREATE POLICY "Librarian and admin can insert lab manuals"
ON public.lab_manuals
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

CREATE POLICY "Librarian and admin can update lab manuals"
ON public.lab_manuals
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

DROP POLICY IF EXISTS "Authenticated users can delete master record PDFs"
ON public.lab_manual_master_records;

DROP POLICY IF EXISTS "Authenticated users can insert master record PDFs"
ON public.lab_manual_master_records;

DROP POLICY IF EXISTS "Authenticated users can update master record PDFs"
ON public.lab_manual_master_records;

CREATE POLICY "Librarian and admin can delete master record PDFs"
ON public.lab_manual_master_records
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

CREATE POLICY "Librarian and admin can insert master record PDFs"
ON public.lab_manual_master_records
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

CREATE POLICY "Librarian and admin can update master record PDFs"
ON public.lab_manual_master_records
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

DROP POLICY IF EXISTS "Authenticated users can delete student record PDFs"
ON public.lab_manual_student_records;

DROP POLICY IF EXISTS "Authenticated users can insert student record PDFs"
ON public.lab_manual_student_records;

DROP POLICY IF EXISTS "Authenticated users can update student record PDFs"
ON public.lab_manual_student_records;

CREATE POLICY "Librarian and admin can delete student record PDFs"
ON public.lab_manual_student_records
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

CREATE POLICY "Librarian and admin can insert student record PDFs"
ON public.lab_manual_student_records
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

CREATE POLICY "Librarian and admin can update student record PDFs"
ON public.lab_manual_student_records
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

DROP POLICY IF EXISTS "Lab manual files can be deleted by lab manual managers"
ON storage.objects;

DROP POLICY IF EXISTS "Lab manual files can be updated by lab manual managers"
ON storage.objects;

DROP POLICY IF EXISTS "Lab manual files can be uploaded by lab manual managers"
ON storage.objects;

CREATE POLICY "Lab manual files can be deleted by lab manual managers"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'lab-manual-files'
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

CREATE POLICY "Lab manual files can be updated by lab manual managers"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'lab-manual-files'
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
)
WITH CHECK (
  bucket_id = 'lab-manual-files'
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

CREATE POLICY "Lab manual files can be uploaded by lab manual managers"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'lab-manual-files'
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian')
  )
);

DROP POLICY IF EXISTS "Authorized users can delete report files"
ON public.report_files;

DROP POLICY IF EXISTS "Authorized users can insert report files"
ON public.report_files;

DROP POLICY IF EXISTS "Authorized users can update report files"
ON public.report_files;

CREATE POLICY "Authorized users can delete report files"
ON public.report_files
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian','faculty','staff')
  )
);

CREATE POLICY "Authorized users can insert report files"
ON public.report_files
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian','faculty','staff')
  )
);

CREATE POLICY "Authorized users can update report files"
ON public.report_files
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian','faculty','staff')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('admin','librarian','faculty','staff')
  )
);