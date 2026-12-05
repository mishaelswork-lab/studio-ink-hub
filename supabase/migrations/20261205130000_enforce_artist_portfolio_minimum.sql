-- Keep artists hidden whenever their approved portfolio falls below the publication minimum.
-- Additive and reversible: this only forces availability off; it never publishes an artist.
CREATE OR REPLACE FUNCTION public.enforce_artist_portfolio_minimum_availability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_artist_id uuid;
  v_artist_ids uuid[];
  v_approved_count integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_artist_ids := ARRAY[OLD.artist_id];
  ELSE
    v_artist_ids := ARRAY[NEW.artist_id];
    IF TG_OP = 'UPDATE' AND OLD.artist_id IS DISTINCT FROM NEW.artist_id THEN
      v_artist_ids := array_append(v_artist_ids, OLD.artist_id);
    END IF;
  END IF;

  FOREACH v_artist_id IN ARRAY v_artist_ids LOOP
    SELECT count(DISTINCT media_url)
      INTO v_approved_count
      FROM public.portfolio_items
     WHERE artist_id = v_artist_id
       AND approved IS TRUE;

    IF v_approved_count < 2 THEN
      UPDATE public.artists
         SET available = false
       WHERE id = v_artist_id
         AND available IS TRUE;
    END IF;
  END LOOP;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_artist_portfolio_minimum_availability() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_artist_portfolio_minimum_availability ON public.portfolio_items;
CREATE TRIGGER enforce_artist_portfolio_minimum_availability
AFTER DELETE OR UPDATE OF artist_id, approved
ON public.portfolio_items
FOR EACH ROW
EXECUTE FUNCTION public.enforce_artist_portfolio_minimum_availability();
