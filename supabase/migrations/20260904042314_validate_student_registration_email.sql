CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
  v_profile_id uuid;
  v_register_number text;
  v_email text;
BEGIN
  /*
   * Student registration is the public registration flow.
   * The role is controlled by the database.
   */
  v_email := lower(trim(NEW.email));

  /*
   * Required institutional student email format:
   *
   * 9536YY244XXX@ritrjpm.ac.in
   *
   * YY  = exactly 2 digits
   * XXX = exactly 3 digits
   */
  IF v_email !~ '^9536[0-9]{2}244[0-9]{3}@ritrjpm\.ac\.in$' THEN
    RAISE EXCEPTION
      'Student email must match the institutional format 9536YY244XXX@ritrjpm.ac.in.';
  END IF;

  /*
   * Read and validate register number.
   */
  v_register_number := NULLIF(
    trim(NEW.raw_user_meta_data->>'register_number'),
    ''
  );

  IF NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), '') IS NULL THEN
    RAISE EXCEPTION 'Full name is required.';
  END IF;

  IF v_register_number IS NULL THEN
    RAISE EXCEPTION 'Register number is required.';
  END IF;

  IF NULLIF(trim(NEW.raw_user_meta_data->>'department'), '') IS NULL THEN
    RAISE EXCEPTION 'Department is required.';
  END IF;

  IF NULLIF(trim(NEW.raw_user_meta_data->>'year'), '') IS NULL THEN
    RAISE EXCEPTION 'Year is required.';
  END IF;

  IF NULLIF(trim(NEW.raw_user_meta_data->>'section'), '') IS NULL THEN
    RAISE EXCEPTION 'Section is required.';
  END IF;

  /*
   * Create the student profile.
   */
  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    role,
    register_number,
    department,
    year,
    section,
    is_active
  )
  VALUES (
    NEW.id,
    NEW.email,
    trim(NEW.raw_user_meta_data->>'full_name'),
    'student',
    v_register_number,
    trim(NEW.raw_user_meta_data->>'department'),
    NULLIF(trim(NEW.raw_user_meta_data->>'year'), '')::integer,
    trim(NEW.raw_user_meta_data->>'section'),
    true
  )
  RETURNING id INTO v_profile_id;

  /*
   * Automatically create the student's library membership.
   *
   * Member ID     = full Register Number
   * Type          = student
   * Maximum books = 2
   * Active        = immediately
   * Approval      = not required
   */
  INSERT INTO public.members (
    profile_id,
    member_code,
    membership_type,
    max_books,
    membership_date,
    expiry_date,
    is_active
  )
  VALUES (
    v_profile_id,
    v_register_number,
    'student',
    2,
    CURRENT_DATE,
    NULL,
    true
  );

  RETURN NEW;
END;
$function$;