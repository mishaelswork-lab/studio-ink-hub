-- Add canonical Indian state and permanent, database-allocated OG rank.
-- Additive migration: does not rewrite existing artist rows or reuse previous ranks.

ALTER TABLE public.artists
  ADD COLUMN IF NOT EXISTS state text,
  ADD COLUMN IF NOT EXISTS og_state_rank integer;

CREATE TABLE IF NOT EXISTS public.artist_state_og_counters (
  state text PRIMARY KEY,
  signup_count integer NOT NULL DEFAULT 0 CHECK (signup_count >= 0)
);

REVOKE ALL ON TABLE public.artist_state_og_counters FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.artist_state_og_counters TO service_role;
ALTER TABLE public.artist_state_og_counters ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.assign_artist_og_state_rank()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  normalized_state text;
  valid_states text[] := ARRAY[
    'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa',
    'Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala',
    'Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland',
    'Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura',
    'Uttar Pradesh','Uttarakhand','West Bengal','Andaman and Nicobar Islands',
    'Chandigarh','Dadra and Nagar Haveli and Daman and Diu','Delhi',
    'Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry'
  ];
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.og_state_rank IS NOT NULL THEN
    IF NEW.state IS DISTINCT FROM OLD.state
       OR NEW.og_state_rank IS DISTINCT FROM OLD.og_state_rank THEN
      RAISE EXCEPTION 'OG signup state and position are permanent'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.state IS NULL OR length(trim(NEW.state)) = 0 THEN
    NEW.state := NULL;
    NEW.og_state_rank := NULL;
    RETURN NEW;
  END IF;

  SELECT s INTO normalized_state
  FROM unnest(valid_states) AS s
  WHERE lower(s) = lower(trim(NEW.state))
  LIMIT 1;

  IF normalized_state IS NULL THEN
    RAISE EXCEPTION 'Choose a valid Indian state or union territory'
      USING ERRCODE = '22023';
  END IF;

  NEW.state := normalized_state;
  INSERT INTO public.artist_state_og_counters AS counters(state, signup_count)
  VALUES (normalized_state, 1)
  ON CONFLICT (state) DO UPDATE
    SET signup_count = counters.signup_count + 1
  RETURNING signup_count INTO NEW.og_state_rank;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.assign_artist_og_state_rank() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS assign_artist_og_state_rank ON public.artists;
CREATE TRIGGER assign_artist_og_state_rank
BEFORE INSERT OR UPDATE ON public.artists
FOR EACH ROW
EXECUTE FUNCTION public.assign_artist_og_state_rank();

CREATE UNIQUE INDEX IF NOT EXISTS artists_unique_og_state_rank
  ON public.artists(state, og_state_rank)
  WHERE og_state_rank IS NOT NULL;

CREATE OR REPLACE FUNCTION public.artist_set_state(p_state text)
RETURNS TABLE(state text, og_state_rank integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_artist public.artists%rowtype;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_state IS NULL OR length(trim(p_state)) < 2 OR length(trim(p_state)) > 100 THEN
    RAISE EXCEPTION 'Choose a valid Indian state or union territory' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_artist
  FROM public.artists
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Artist profile not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_artist.state IS NOT NULL AND lower(v_artist.state) <> lower(trim(p_state)) THEN
    RAISE EXCEPTION 'State cannot be changed after initial selection' USING ERRCODE = '42501';
  END IF;

  IF v_artist.state IS NULL THEN
    UPDATE public.artists
    SET state = trim(p_state)
    WHERE id = v_artist.id
    RETURNING * INTO v_artist;
  END IF;

  RETURN QUERY SELECT v_artist.state, v_artist.og_state_rank;
END;
$$;

REVOKE ALL ON FUNCTION public.artist_set_state(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.artist_set_state(text) TO authenticated;

COMMENT ON COLUMN public.artists.og_state_rank IS
  'Permanent, server-allocated signup position in the selected state; positions 1 through 150 qualify for OG. Never decrement counters or reuse positions.';
COMMENT ON COLUMN public.artists.state IS
  'Canonical Indian state or union territory; immutable after initial selection and OG allocation.';
