/*
# Fix: Create missing auth.identities records for demo users

## Problem
The seed migration inserted demo users into auth.users but did not create
corresponding rows in auth.identities. GoTrue (Supabase Auth) requires an
identity record for the "email" provider to authenticate via password login.
Without it, signInWithPassword returns "Invalid login credentials" even when
the email and password are correct.

## Fix
Insert one identity row per demo user with provider='email', linking back
to the auth.users record via user_id and provider_id (set to the user's id).
The email column is generated from identity_data, so we do not set it directly.
*/

INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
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
  SELECT 1 FROM auth.identities i WHERE i.user_id = u.id AND i.provider = 'email'
);