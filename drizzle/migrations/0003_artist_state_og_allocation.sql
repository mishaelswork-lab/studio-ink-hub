ALTER TABLE public.artists
  ADD COLUMN IF NOT EXISTS state text,
  ADD COLUMN IF NOT EXISTS og_state_rank integer;

CREATE TABLE public.artist_state_og_counters (
  state text PRIMARY KEY,
  signup_count integer NOT NULL DEFAULT 0
);
GRANT ALL ON TABLE public.artist_state_og_counters TO service_role;
REVOKE ALL ON TABLE public.artist_state_og_counters FROM PUBLIC, anon, authenticated;
ALTER TABLE public.artist_state_og_counters ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.assign_artist_og_state_rank()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  normalized_state text;
  valid_states text[] := ARRAY[
    'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa',
    'Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala',
    'Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Manipur','Mizoram',
    'Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana',
    'Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
    'Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu',
    'Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry'
  ];
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.og_state_rank IS NOT NULL THEN
    IF NEW.state IS DISTINCT FROM OLD.state OR NEW.og_state_rank IS DISTINCT FROM OLD.og_state_rank THEN
      RAISE EXCEPTION 'OG signup state and position are permanent' USING ERRCODE = '42501';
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
    RAISE EXCEPTION 'Choose a valid Indian state or union territory' USING ERRCODE = '22023';
  END IF;

  NEW.state := normalized_state;
  INSERT INTO public.artist_state_og_counters AS counters(state, signup_count)
  VALUES (normalized_state, 1)
  ON CONFLICT (state) DO UPDATE SET signup_count = counters.signup_count + 1
  RETURNING signup_count INTO NEW.og_state_rank;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.assign_artist_og_state_rank() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER assign_artist_og_state_rank
BEFORE INSERT OR UPDATE ON public.artists
FOR EACH ROW EXECUTE FUNCTION public.assign_artist_og_state_rank();

CREATE UNIQUE INDEX artists_unique_og_state_rank ON public.artists(state, og_state_rank)
WHERE og_state_rank IS NOT NULL;
COMMENT ON COLUMN public.artists.og_state_rank IS 'Permanent, server-allocated signup position in the selected state; positions 1 through 150 qualify for OG. Never decrement counters or reuse positions.';
COMMENT ON COLUMN public.artists.state IS 'Canonical Indian state or union territory; immutable after OG signup allocation. Legacy profiles may choose their state once.';