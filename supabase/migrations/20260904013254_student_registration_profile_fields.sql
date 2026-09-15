ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS year integer,
ADD COLUMN IF NOT EXISTS section text;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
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
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    'student',
    NEW.raw_user_meta_data->>'register_number',
    NEW.raw_user_meta_data->>'department',
    NULLIF(NEW.raw_user_meta_data->>'year', '')::integer,
    NEW.raw_user_meta_data->>'section',
    true
  );

  RETURN NEW;
END;
$$;
