/* -------------------------------------------------------------------------- */
/*  DEMO USERS SEED — LOCAL / DEVELOPMENT ONLY                                */
/* -------------------------------------------------------------------------- */

/* WARNING: This file is intentionally OUTSIDE supabase/migrations/ so that   */
/* it is NOT executed as part of the standard numbered migration sequence.    */
/*                                                                              */
/* It seeds six demo auth users (one per role) with hardcoded passwords for   */
/* local development and manual testing. NEVER run this against staging or    */
/* production.                                                                 */
/*                                                                              */
/* To run locally (after `supabase start` or against a local Supabase):       */
/*   supabase db seed --file supabase/seed/demo-users.sql                      */
/*                                                                              */
/* Demo credentials (email / password):                                         */
/*   admin@library.edu      / LibraryAdmin123                                   */
/*   hod@library.edu        / LibraryHod123                                     */
/*   librarian@library.edu  / LibraryStaff123                                   */
/*   staff@library.edu      / LibraryStaff123                                   */
/*   faculty@library.edu    / LibraryMember123                                  */
/*   student@library.edu    / LibraryMember123                                  */
/* -------------------------------------------------------------------------- */

-- Insert demo auth users only if they don't already exist.
INSERT INTO auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  last_sign_in_at
)
SELECT
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(),
  'authenticated',
  'authenticated',
  email,
  pwd,
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  meta,
  now(),
  now(),
  null
FROM (VALUES
  ('admin@library.edu',  extensions.crypt('LibraryAdmin123',  extensions.gen_salt('bf', 10)), '{"full_name":"System Administrator","role":"admin"}'::jsonb),
  ('hod@library.edu',    extensions.crypt('LibraryHod123',    extensions.gen_salt('bf', 10)), '{"full_name":"Prof. Robert Chen","role":"hod"}'::jsonb),
  ('librarian@library.edu', extensions.crypt('LibraryStaff123', extensions.gen_salt('bf', 10)), '{"full_name":"Dr. James Lee","role":"librarian"}'::jsonb),
  ('staff@library.edu',   extensions.crypt('LibraryStaff123',   extensions.gen_salt('bf', 10)), '{"full_name":"Maria Garcia","role":"staff"}'::jsonb),
  ('faculty@library.edu', extensions.crypt('LibraryMember123', extensions.gen_salt('bf', 10)), '{"full_name":"Prof. Emily Rodriguez","role":"faculty"}'::jsonb),
  ('student@library.edu', extensions.crypt('LibraryMember123', extensions.gen_salt('bf', 10)), '{"full_name":"Sarah Johnson","role":"student"}'::jsonb)
) AS t(email, pwd, meta)
WHERE NOT EXISTS (
  SELECT 1 FROM auth.users u WHERE u.email = t.email
);

-- Create matching auth.identities rows (required for email/password login).
INSERT INTO auth.identities (
  provider_id,
  user_id,
  identity_data,
  provider,
  created_at,
  updated_at
)
SELECT
  u.id::text,
  u.id,
  jsonb_build_object(
    'sub', u.id::text,
    'email', u.email,
    'email_verified', true
  ),
  'email',
  now(),
  now()
FROM auth.users u
WHERE u.email IN (
  'admin@library.edu',
  'hod@library.edu',
  'librarian@library.edu',
  'staff@library.edu',
  'faculty@library.edu',
  'student@library.edu'
)
AND NOT EXISTS (
  SELECT 1
  FROM auth.identities i
  WHERE i.user_id = u.id
    AND i.provider = 'email'
);

-- Update demo profiles with display info.
UPDATE public.profiles SET
  full_name = 'System Administrator',
  department = 'Administration',
  role = 'admin',
  employee_id = 'EMP-001',
  phone = '+1 (555) 100-0001'
WHERE email = 'admin@library.edu';

UPDATE public.profiles SET
  full_name = 'Prof. Robert Chen',
  department = 'Computer Science',
  role = 'hod',
  employee_id = 'EMP-002',
  phone = '+1 (555) 100-0002'
WHERE email = 'hod@library.edu';

UPDATE public.profiles SET
  full_name = 'Dr. James Lee',
  department = 'Computer Science',
  role = 'librarian',
  employee_id = 'EMP-003',
  phone = '+1 (555) 100-0003'
WHERE email = 'librarian@library.edu';

UPDATE public.profiles SET
  full_name = 'Maria Garcia',
  department = 'Computer Science',
  role = 'staff',
  employee_id = 'EMP-004',
  phone = '+1 (555) 100-0004'
WHERE email = 'staff@library.edu';

UPDATE public.profiles SET
  full_name = 'Prof. Emily Rodriguez',
  department = 'Computer Science',
  role = 'faculty',
  employee_id = 'EMP-005',
  phone = '+1 (555) 100-0005'
WHERE email = 'faculty@library.edu';

UPDATE public.profiles SET
  full_name = 'Sarah Johnson',
  department = 'Computer Science',
  role = 'student',
  register_number = 'CS2024001',
  phone = '+1 (555) 100-0006'
WHERE email = 'student@library.edu';
