-- Phase 2 follow-up: add missing storage.objects RLS policies.
--
-- Existing migration 20261004030000_harden_library_module_rls.sql creates
-- storage.objects policies only for the lab-manual-files bucket (INSERT,
-- UPDATE, DELETE for admin/librarian). It is missing:
--
--   1. A SELECT policy for lab-manual-files (required by createSignedUrl
--      used in getLabManualPdfUrl / getLabManualRecordPdfUrl).
--   2. ALL storage.objects policies for the report-files bucket (required
--      by uploadReportPdf / deleteReportPdf / getReportPdfUrl in
--      src/services/reports.ts).
--
-- This migration is idempotent: it uses DROP POLICY IF EXISTS followed by
-- CREATE POLICY with unique names that do not collide with the existing
-- policy names from 20261004030000_harden_library_module_rls.sql. No
-- existing migrations are edited or renamed.
BEGIN;

-- ============================================================
-- lab-manual-files: missing SELECT policy
-- ============================================================
DROP POLICY IF EXISTS "Lab manual files can be read by lab manual managers"
  ON storage.objects;

CREATE POLICY "Lab manual files can be read by lab manual managers"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'lab-manual-files'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role IN ('admin', 'librarian')
    )
  );

-- ============================================================
-- report-files: SELECT, INSERT, UPDATE, DELETE policies
-- Roles match public.report_files table RLS:
--   admin, librarian, faculty, staff
-- ============================================================
DROP POLICY IF EXISTS "Report files can be read by authorized users"
  ON storage.objects;

CREATE POLICY "Report files can be read by authorized users"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'report-files'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role IN ('admin', 'librarian', 'faculty', 'staff')
    )
  );

DROP POLICY IF EXISTS "Report files can be uploaded by authorized users"
  ON storage.objects;

CREATE POLICY "Report files can be uploaded by authorized users"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'report-files'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role IN ('admin', 'librarian', 'faculty', 'staff')
    )
  );

DROP POLICY IF EXISTS "Report files can be updated by authorized users"
  ON storage.objects;

CREATE POLICY "Report files can be updated by authorized users"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'report-files'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role IN ('admin', 'librarian', 'faculty', 'staff')
    )
  )
  WITH CHECK (
    bucket_id = 'report-files'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role IN ('admin', 'librarian', 'faculty', 'staff')
    )
  );

DROP POLICY IF EXISTS "Report files can be deleted by authorized users"
  ON storage.objects;

CREATE POLICY "Report files can be deleted by authorized users"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'report-files'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role IN ('admin', 'librarian', 'faculty', 'staff')
    )
  );

COMMIT;
