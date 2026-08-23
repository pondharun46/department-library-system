/*
# Seed demo users for all six roles

## Purpose
Create six demo auth users (one per role) for development and testing.
Each user gets an entry in auth.users with a bcrypt-hashed password, and
the handle_new_user trigger will automatically create their profile row.

## Demo Users
1. admin@library.edu       — Admin       — "LibraryAdmin123"
2. hod@library.edu         — HOD         — "LibraryHod123"
3. librarian@library.edu   — Librarian   — "LibraryStaff123"
4. staff@library.edu       — Staff       — "LibraryStaff123"
5. faculty@library.edu     — Faculty     — "LibraryMember123"
6. student@library.edu     — Student     — "LibraryMember123"

## Important Notes
1. Passwords are hashed using crypt() with bf (blowfish) — the same scheme
   Supabase Auth uses for password storage.
2. The handle_new_user trigger fires AFTER INSERT on auth.users, creating
   a profile row with the role from raw_user_meta_data.
3. After the trigger creates the initial profile, we UPDATE the profiles
   table to set the correct full_name, department, register_number,
   employee_id, and role for each demo user.
4. These are DEVELOPMENT credentials only. In production, users would be
   created through the Supabase Auth signup API.
5. Email confirmation is bypassed by setting email_confirmed_at.
6. Idempotency: uses WHERE NOT EXISTS to avoid duplicate inserts on re-run.
*/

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
  now(), now(), null
FROM (VALUES
  ('admin@library.edu',     crypt('LibraryAdmin123',  gen_salt('bf', 10)), '{"full_name":"System Administrator","role":"admin"}'::jsonb),
  ('hod@library.edu',       crypt('LibraryHod123',    gen_salt('bf', 10)), '{"full_name":"Prof. Robert Chen","role":"hod"}'::jsonb),
  ('librarian@library.edu', crypt('LibraryStaff123', gen_salt('bf', 10)), '{"full_name":"Dr. James Lee","role":"librarian"}'::jsonb),
  ('staff@library.edu',     crypt('LibraryStaff123', gen_salt('bf', 10)), '{"full_name":"Maria Garcia","role":"staff"}'::jsonb),
  ('faculty@library.edu',   crypt('LibraryMember123',gen_salt('bf', 10)), '{"full_name":"Prof. Emily Rodriguez","role":"faculty"}'::jsonb),
  ('student@library.edu',   crypt('LibraryMember123',gen_salt('bf', 10)), '{"full_name":"Sarah Johnson","role":"student"}'::jsonb)
) AS t(email, pwd, meta)
WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.email = t.email);

-- Create matching auth.identities rows. GoTrue requires an identity record
-- for the "email" provider; without it signInWithPassword rejects all logins.
INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
SELECT
  u.id::text,
  u.id,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email',
  now(),
  now()
FROM auth.users u
WHERE u.email IN (
  'admin@library.edu', 'hod@library.edu', 'librarian@library.edu',
  'staff@library.edu', 'faculty@library.edu', 'student@library.edu'
)
AND NOT EXISTS (
  SELECT 1 FROM auth.identities i WHERE i.user_id = u.id AND i.provider = 'email'
);

-- Update the profiles created by the trigger with full details.
UPDATE profiles SET
  full_name = 'System Administrator',
  department = 'Administration',
  role = 'admin',
  employee_id = 'EMP-001',
  phone = '+1 (555) 100-0001'
WHERE email = 'admin@library.edu';

UPDATE profiles SET
  full_name = 'Prof. Robert Chen',
  department = 'Computer Science',
  role = 'hod',
  employee_id = 'EMP-002',
  phone = '+1 (555) 100-0002'
WHERE email = 'hod@library.edu';

UPDATE profiles SET
  full_name = 'Dr. James Lee',
  department = 'Computer Science',
  role = 'librarian',
  employee_id = 'EMP-003',
  phone = '+1 (555) 100-0003'
WHERE email = 'librarian@library.edu';

UPDATE profiles SET
  full_name = 'Maria Garcia',
  department = 'Computer Science',
  role = 'staff',
  employee_id = 'EMP-004',
  phone = '+1 (555) 100-0004'
WHERE email = 'staff@library.edu';

UPDATE profiles SET
  full_name = 'Prof. Emily Rodriguez',
  department = 'Computer Science',
  role = 'faculty',
  employee_id = 'EMP-005',
  phone = '+1 (555) 100-0005'
WHERE email = 'faculty@library.edu';

UPDATE profiles SET
  full_name = 'Sarah Johnson',
  department = 'Computer Science',
  role = 'student',
  register_number = 'CS2024001',
  phone = '+1 (555) 100-0006'
WHERE email = 'student@library.edu';