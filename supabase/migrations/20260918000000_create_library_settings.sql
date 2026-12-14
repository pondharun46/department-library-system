-- Library Policy Settings
-- Makes institutional library policies persistent and migration-controlled.

CREATE TABLE IF NOT EXISTS public.library_settings (
  id integer PRIMARY KEY DEFAULT 1,
  loan_duration_days integer NOT NULL DEFAULT 14,
  max_renewals integer NOT NULL DEFAULT 2,
  student_borrow_limit integer NOT NULL DEFAULT 3,
  faculty_borrow_limit integer NOT NULL DEFAULT 5,
  fine_per_day numeric(10,2) NOT NULL DEFAULT 10.00,
  max_fine numeric(10,2) NOT NULL DEFAULT 500.00,
  reminder_days_before_due integer NOT NULL DEFAULT 2,
  reservation_expiry_days integer NOT NULL DEFAULT 2,
  block_borrowing_on_max_fine boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT library_settings_singleton CHECK (id = 1),
  CONSTRAINT valid_loan_duration CHECK (loan_duration_days > 0),
  CONSTRAINT valid_max_renewals CHECK (max_renewals >= 0),
  CONSTRAINT valid_student_limit CHECK (student_borrow_limit > 0),
  CONSTRAINT valid_faculty_limit CHECK (faculty_borrow_limit > 0),
  CONSTRAINT valid_fine_per_day CHECK (fine_per_day >= 0),
  CONSTRAINT valid_max_fine CHECK (max_fine >= 0),
  CONSTRAINT valid_reminder_days CHECK (reminder_days_before_due >= 0),
  CONSTRAINT valid_reservation_expiry CHECK (reservation_expiry_days > 0)
);

INSERT INTO public.library_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.library_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read library settings"
ON public.library_settings;

CREATE POLICY "Authenticated users can read library settings"
ON public.library_settings
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Admins can update library settings"
ON public.library_settings;

CREATE POLICY "Admins can update library settings"
ON public.library_settings
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin'
      AND profiles.is_active = true
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin'
      AND profiles.is_active = true
  )
);

DROP TRIGGER IF EXISTS library_settings_updated_at
ON public.library_settings;

CREATE TRIGGER library_settings_updated_at
BEFORE UPDATE ON public.library_settings
FOR EACH ROW
EXECUTE FUNCTION public.handle_library_updated_at();

-- Keep the table ready for the application service.
CREATE INDEX IF NOT EXISTS idx_library_settings_id
ON public.library_settings(id);

-- ============================================================
-- END LIBRARY POLICY SETTINGS
-- ============================================================
