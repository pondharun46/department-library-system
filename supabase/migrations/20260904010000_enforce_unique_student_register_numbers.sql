-- ============================================================
-- ENFORCE UNIQUE STUDENT REGISTER NUMBERS
--
-- NULL values are allowed because existing accounts may not
-- have completed their student profile yet.
-- ============================================================

CREATE UNIQUE INDEX IF NOT EXISTS
  idx_profiles_student_register_number_unique
ON public.profiles (register_number)
WHERE role = 'student'
  AND register_number IS NOT NULL;
  