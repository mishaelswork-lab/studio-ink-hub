-- Keep auth users, profiles and customer roles in sync.
-- profiles.id is the auth.users primary key in the live Tartspace schema.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_display_name text;
BEGIN
  v_display_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(btrim(NEW.email), ''),
    NULLIF(btrim(NEW.phone), ''),
    'Tart user'
  );

  INSERT INTO public.profiles (id, user_id, display_name)
  VALUES (NEW.id, NEW.id, v_display_name)
  ON CONFLICT (id) DO UPDATE
    SET user_id = COALESCE(public.profiles.user_id, EXCLUDED.user_id),
        display_name = CASE
          WHEN public.profiles.display_name IS NULL OR btrim(public.profiles.display_name) = ''
          THEN EXCLUDED.display_name
          ELSE public.profiles.display_name
        END;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'customer'::public.app_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  -- Preserve the user's explicit signup attestations even when email confirmation
  -- means the client has no authenticated session immediately after sign-up.
  IF NEW.raw_user_meta_data ->> 'age_confirmed' = 'true' THEN
    INSERT INTO public.consent_records (user_id, purpose, granted, policy_version)
    VALUES (
      NEW.id,
      'age_verification',
      true,
      COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'consent_policy_version', ''), 'v1')
    );
  END IF;
  IF NEW.raw_user_meta_data ->> 'privacy_consent' = 'true' THEN
    INSERT INTO public.consent_records (user_id, purpose, granted, policy_version)
    VALUES (
      NEW.id,
      'privacy_policy',
      true,
      COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'consent_policy_version', ''), 'v1')
    );
  END IF;
  IF NEW.raw_user_meta_data ->> 'terms_accepted' = 'true' THEN
    INSERT INTO public.consent_records (user_id, purpose, granted, policy_version)
    VALUES (
      NEW.id,
      'terms_of_service',
      true,
      COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'consent_policy_version', ''), 'v1')
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Repair profiles/roles for any accounts created before this trigger is installed.
INSERT INTO public.profiles (id, user_id, display_name)
SELECT
  u.id,
  u.id,
  COALESCE(
    NULLIF(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(btrim(u.email), ''),
    NULLIF(btrim(u.phone), ''),
    'Tart user'
  )
FROM auth.users u
ON CONFLICT (id) DO UPDATE
  SET user_id = COALESCE(public.profiles.user_id, EXCLUDED.user_id),
      display_name = CASE
        WHEN public.profiles.display_name IS NULL OR btrim(public.profiles.display_name) = ''
        THEN EXCLUDED.display_name
        ELSE public.profiles.display_name
      END;

INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'customer'::public.app_role
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id
)
ON CONFLICT (user_id, role) DO NOTHING;
