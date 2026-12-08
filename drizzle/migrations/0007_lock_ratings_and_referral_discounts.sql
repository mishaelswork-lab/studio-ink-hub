CREATE OR REPLACE FUNCTION public.lock_artist_rating()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF current_setting('tart.rating_sync', true) = 'on' OR auth.role() = 'service_role' OR public.has_role(auth.uid(), 'admin') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.rating := NULL;
  ELSE
    NEW.rating := OLD.rating;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS a_lock_artist_rating ON public.artists;
CREATE TRIGGER a_lock_artist_rating BEFORE INSERT OR UPDATE ON public.artists FOR EACH ROW EXECUTE FUNCTION public.lock_artist_rating();

CREATE OR REPLACE FUNCTION public.validate_review()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b record;
BEGIN
  IF NEW.rating IS NULL OR NEW.rating < 1 OR NEW.rating > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5';
  END IF;
  IF NEW.comment IS NOT NULL AND length(NEW.comment) > 1000 THEN
    RAISE EXCEPTION 'Review must be 1000 characters or fewer';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.booking_id IS DISTINCT FROM OLD.booking_id OR NEW.artist_id IS DISTINCT FROM OLD.artist_id OR NEW.customer_id IS DISTINCT FROM OLD.customer_id) THEN
    RAISE EXCEPTION 'Review booking details cannot be changed';
  END IF;
  IF auth.role() = 'service_role' OR public.has_role(auth.uid(), 'admin') THEN
    RETURN NEW;
  END IF;
  SELECT customer_id, artist_id, status INTO b FROM public.bookings WHERE id = NEW.booking_id;
  IF NOT FOUND OR b.customer_id IS DISTINCT FROM NEW.customer_id OR b.artist_id <> NEW.artist_id OR b.status <> 'completed' THEN
    RAISE EXCEPTION 'Only the customer of a completed booking can review this artist';
  END IF;
  IF EXISTS (SELECT 1 FROM public.artists WHERE id = NEW.artist_id AND user_id = NEW.customer_id) THEN
    RAISE EXCEPTION 'Artists cannot review themselves';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS validate_review ON public.reviews;
CREATE TRIGGER validate_review BEFORE INSERT OR UPDATE ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.validate_review();

CREATE OR REPLACE FUNCTION public.sync_artist_rating()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE aid uuid := COALESCE(NEW.artist_id, OLD.artist_id);
BEGIN
  PERFORM set_config('tart.rating_sync', 'on', true);
  UPDATE public.artists SET rating = (SELECT round(avg(rating)::numeric, 1) FROM public.reviews WHERE artist_id = aid) WHERE id = aid;
  PERFORM set_config('tart.rating_sync', 'off', true);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sync_artist_rating ON public.reviews;
CREATE TRIGGER sync_artist_rating AFTER INSERT OR UPDATE OF rating OR DELETE ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.sync_artist_rating();

CREATE OR REPLACE FUNCTION public.enforce_referral_rules()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d int;
BEGIN
  IF auth.role() = 'service_role' THEN RETURN NEW; END IF;
  SELECT LEAST(GREATEST(COALESCE((value->>'referral_discount')::int, 100), 0), 200) INTO d FROM public.platform_settings WHERE key = 'pricing';
  NEW.discount_amount := COALESCE(d, 100);
  NEW.used := false;
  NEW.referred_id := NULL;
  IF NEW.referral_code !~ '^[A-Z0-9]{4,20}$' THEN
    RAISE EXCEPTION 'Invalid referral code';
  END IF;
  IF (SELECT count(*) FROM public.referrals WHERE referrer_id = NEW.referrer_id AND used = false) >= 3 THEN
    RAISE EXCEPTION 'You already have unused referral codes';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS enforce_referral_rules ON public.referrals;
CREATE TRIGGER enforce_referral_rules BEFORE INSERT ON public.referrals FOR EACH ROW EXECUTE FUNCTION public.enforce_referral_rules();

UPDATE public.referrals SET discount_amount = 100 WHERE used = false AND discount_amount > 100;
REVOKE EXECUTE ON FUNCTION public.lock_artist_rating(), public.validate_review(), public.sync_artist_rating(), public.enforce_referral_rules() FROM public, anon, authenticated;