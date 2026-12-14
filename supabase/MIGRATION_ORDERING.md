# Migration Ordering Notes

This document records non-obvious ordering and dependency facts about the
`supabase/migrations/` directory that are not visible from file names alone.

## Duplicate `20261004030000` timestamp

Two migrations share the same timestamp prefix `20261004030000`:

1. `20261004030000_harden_library_module_rls.sql`
2. `20261004030000_update_renew_book_for_custom_due_date.sql`

Supabase CLI sorts migrations by filename, so `harden_library_module_rls.sql`
runs before `update_renew_book_for_custom_due_date.sql` alphabetically. This
ordering is intentional and does not cause a dependency conflict: the RLS
hardening migration creates policies on tables that already exist (or are
created by the missing-schema migration below), while the renew_book migration
only redefines a function.

Neither file should be renamed or edited — both are already applied to
staging. All fixes are delivered as new forward migrations.

## Missing tables/buckets resolved by `20261214040000_create_missing_schema_objects.sql`

`20261004030000_harden_library_module_rls.sql` creates RLS policies on the
following objects that had no `CREATE TABLE` or bucket setup in any migration:

- `public.profiles` (with `department` column)
- `public.roles`
- `public.audit_logs`
- `public.lab_manuals`
- `public.lab_manual_master_records`
- `public.lab_manual_student_records`
- `public.reports`
- `public.report_files`
- Storage buckets: `lab-manual-files`, `report-files`

Migration `20261214040000_create_missing_schema_objects.sql` (applied as a new
forward migration on branch `fix/p0-02-schema-migrations`) creates all of these
idempotently using `CREATE TABLE IF NOT EXISTS` and
`INSERT ... ON CONFLICT DO NOTHING`. This resolves the missing dependencies
without rewriting already-applied migration history.

## Nested `supabase/migrations/supabase/migrations/` directory

A stray nested copy exists at
`supabase/migrations/supabase/migrations/20260903210000_remove_staff_member_management.sql`.

- The Supabase CLI only scans the top-level `supabase/migrations/` directory,
  so this nested file is **not** executed as part of the migration sequence.
- Its logic (restricting `members` writes to admin/librarian) is superseded by
  `20261214010000_reconcile_phase2_members_rls_and_active_role.sql`, which
  applies the same restriction with the additional `is_active = true` guard.
- It is left in place untouched; no action is required.

## Demo user seeding (local only)

Demo users are **not** seeded by any numbered migration in production runs.
The original `20260823053939_seed_demo_users.sql` remains in the migration
history (already applied) but is not re-run for new environments.

A separate, explicitly local-only seed file lives at
`supabase/seed/demo-users.sql`. It is **outside** `supabase/migrations/` and
must be executed manually (e.g. `supabase db seed --file ...`) only against
local/development databases. It must never be run against staging or
production.
