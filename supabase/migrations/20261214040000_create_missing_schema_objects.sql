-- Phase 2 follow-up: create schema objects referenced by the application
-- but never created by any migration in the repo.
--
-- Tables referenced by code / RLS policies but missing CREATE TABLE:
--   profiles, audit_logs, lab_manuals, lab_manual_master_records,
--   lab_manual_student_records, reports, report_files, roles
--
-- Storage buckets referenced by code / policies but never created:
--   lab-manual-files, report-files
--
-- Idempotent design: CREATE TABLE IF NOT EXISTS and
-- INSERT ... ON CONFLICT DO NOTHING so the migration is safe to apply
-- against staging where some of these objects may already exist outside
-- migration control. No existing migrations are modified.
BEGIN;

-- ============================================================
-- 1. profiles table (FK target for members, loans, notifications)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'student',
  is_active boolean NOT NULL DEFAULT true,
  full_name text,
  email text,
  department text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Add department to profiles if the table already existed without it
-- (referenced by current_user_department() and the HOD RLS policy).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS department text;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 2. roles table (seed target referenced by create_library_core.sql)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.roles (
  name text PRIMARY KEY,
  description text
);

INSERT INTO public.roles (name, description) VALUES
  ('admin', 'Full system administrator'),
  ('hod', 'Head of Department'),
  ('librarian', 'Library administrator and librarian'),
  ('staff', 'Library support staff'),
  ('faculty', 'Faculty library member'),
  ('student', 'Student library member')
ON CONFLICT (name) DO NOTHING;

-- ============================================================
-- 3. audit_logs table
-- ============================================================
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  action text NOT NULL,
  entity_type text,
  entity_id uuid,
  details jsonb DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 4. lab_manuals table
-- ============================================================
CREATE TABLE IF NOT EXISTS public.lab_manuals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  serial_number integer NOT NULL,
  manual_id text NOT NULL UNIQUE,
  sem text NOT NULL,
  subject_code text NOT NULL,
  title text NOT NULL,
  master_record text,
  student_record text,
  file_path text,
  file_name text,
  file_size integer,
  file_type text,
  master_record_file_path text,
  master_record_file_name text,
  master_record_file_size integer,
  master_record_file_type text,
  student_record_file_path text,
  student_record_file_name text,
  student_record_file_size integer,
  student_record_file_type text,
  regulation text,
  batch text,
  academic_year text,
  faculty_in_charge text,
  status text NOT NULL DEFAULT 'Planned'
    CHECK (status IN ('Planned', 'In Progress', 'Completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.lab_manuals ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 5. lab_manual_master_records table
-- ============================================================
CREATE TABLE IF NOT EXISTS public.lab_manual_master_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_manual_id uuid NOT NULL REFERENCES public.lab_manuals(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_size integer NOT NULL,
  file_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.lab_manual_master_records ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 6. lab_manual_student_records table
-- ============================================================
CREATE TABLE IF NOT EXISTS public.lab_manual_student_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_manual_id uuid NOT NULL REFERENCES public.lab_manuals(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_size integer NOT NULL,
  file_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.lab_manual_student_records ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- 7. reports table
-- ============================================================
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  serial_number integer NOT NULL,
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'Planned',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 8. report_files table
-- ============================================================
CREATE TABLE IF NOT EXISTS public.report_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_size integer NOT NULL,
  file_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.report_files ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 9. Storage buckets (idempotent)
-- ============================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('lab-manual-files', 'lab-manual-files', false, 10485760, ARRAY['application/pdf']),
  ('report-files', 'report-files', false, 10485760, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

COMMIT;

