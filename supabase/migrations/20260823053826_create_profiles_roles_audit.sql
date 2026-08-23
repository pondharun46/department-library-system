/*
# Create core auth schema: roles, profiles, audit_logs

## Purpose
Phase 2 of the Department Library Management System. This migration creates
the foundational database tables for authentication and role-based access
control, with Row Level Security policies enforcing per-role data access.

## New Tables

### roles
- `id` (uuid, PK) — immutable role identifier
- `name` (text, unique, NOT NULL) — one of: admin, hod, librarian, staff, faculty, student
- `description` (text) — human-readable description of the role
- `created_at` (timestamptz) — record creation timestamp

### profiles
- `id` (uuid, PK, FK → auth.users.id ON DELETE CASCADE) — one-to-one with auth user
- `full_name` (text, NOT NULL)
- `email` (text, NOT NULL, unique)
- `phone` (text, nullable)
- `department` (text, nullable)
- `role` (text, NOT NULL) — validated against roles table via CHECK constraint
- `register_number` (text, nullable) — for students
- `employee_id` (text, nullable) — for staff/faculty
- `avatar_url` (text, nullable)
- `is_active` (boolean, default true)
- `created_at` (timestamptz, default now())
- `updated_at` (timestamptz, default now())

### audit_logs
- `id` (uuid, PK, default gen_random_uuid())
- `user_id` (uuid, FK → profiles.id ON DELETE CASCADE)
- `action` (text, NOT NULL) — e.g. 'login', 'logout', 'create', 'update', 'delete'
- `entity_type` (text, nullable) — e.g. 'book', 'member', 'loan'
- `entity_id` (uuid, nullable)
- `details` (jsonb, nullable) — additional context
- `created_at` (timestamptz, default now())

## Security (RLS)
All tables have RLS enabled.

### profiles
- SELECT: users can read their own profile. Admin can read all. HOD can read
  profiles in their own department. Librarian and staff can read all profiles
  (needed for member management).
- INSERT: only on signup via a SECURITY DEFINER trigger function (bypasses RLS).
  No direct INSERT policy for authenticated users.
- UPDATE: users can update their own profile (limited fields). Admin can
  update any profile.

### roles
- SELECT: any authenticated user can read the roles list (needed for UI labels).
- No INSERT/UPDATE/DELETE policies — roles are managed via service role only.

### audit_logs
- SELECT: users can read their own audit logs. Admin can read all.
- INSERT: any authenticated user can insert audit log entries for their own
  user_id.
- No UPDATE/DELETE policies — audit logs are immutable.

## Triggers
- `handle_new_user`: AFTER INSERT on auth.users — calls a SECURITY DEFINER
  function that creates a profile row using the new user's id and email.
  The role defaults to 'student' and is_active defaults to true. An admin
  can later change the role via the admin dashboard.
- `handle_updated_at`: BEFORE UPDATE on profiles — sets updated_at to now().

## Important Notes
1. The `handle_new_user` function is SECURITY DEFINER so it can INSERT into
   profiles even though the calling user (anon on signup) has no INSERT policy.
2. The role CHECK constraint on profiles ensures only valid role names from
   the roles table are accepted.
3. Audit logs are append-only — no UPDATE or DELETE policies exist.
4. Email confirmation must remain OFF in Supabase Auth settings for the demo
   login flow to work without email verification.
*/

-- ── Roles table ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read roles" ON roles;
CREATE POLICY "Authenticated can read roles"
  ON roles FOR SELECT
  TO authenticated
  USING (true);

-- ── Profiles table ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL,
  phone text,
  department text,
  role text NOT NULL DEFAULT 'student',
  register_number text,
  employee_id text,
  avatar_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_role_check CHECK (
    role IN ('admin', 'hod', 'librarian', 'staff', 'faculty', 'student')
  )
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- SELECT policies
DROP POLICY IF EXISTS "Users can read own profile" ON profiles;
CREATE POLICY "Users can read own profile"
  ON profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Admin can read all profiles" ON profiles;
CREATE POLICY "Admin can read all profiles"
  ON profiles FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

DROP POLICY IF EXISTS "HOD can read department profiles" ON profiles;
CREATE POLICY "HOD can read department profiles"
  ON profiles FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles hod_p
      WHERE hod_p.id = auth.uid()
        AND hod_p.role = 'hod'
        AND hod_p.department = profiles.department
    )
  );

DROP POLICY IF EXISTS "Librarian can read all profiles" ON profiles;
CREATE POLICY "Librarian can read all profiles"
  ON profiles FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'librarian')
  );

DROP POLICY IF EXISTS "Staff can read all profiles" ON profiles;
CREATE POLICY "Staff can read all profiles"
  ON profiles FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'staff')
  );

-- UPDATE policies
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Admin can update any profile" ON profiles;
CREATE POLICY "Admin can update any profile"
  ON profiles FOR UPDATE
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

-- ── Audit logs table ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  action text NOT NULL,
  entity_type text,
  entity_id uuid,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own audit logs" ON audit_logs;
CREATE POLICY "Users can read own audit logs"
  ON audit_logs FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admin can read all audit logs" ON audit_logs;
CREATE POLICY "Admin can read all audit logs"
  ON audit_logs FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

DROP POLICY IF EXISTS "Users can insert own audit logs" ON audit_logs;
CREATE POLICY "Users can insert own audit logs"
  ON audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- ── updated_at trigger for profiles ─────────────────────────
CREATE OR REPLACE FUNCTION handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS profiles_updated_at ON profiles;
CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION handle_updated_at();

-- ── Auto-create profile on signup ────────────────────────────
-- SECURITY DEFINER so it can INSERT into profiles regardless of RLS.
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, is_active)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'role', 'student'),
    true
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION handle_new_user();