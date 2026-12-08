-- Prevent duplicate portfolio rows or video items from satisfying the
-- minimum-photo requirement during admin approval.
CREATE OR REPLACE FUNCTION public.admin_review_artist(
  p_artist_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS public.artists
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_admin uuid := auth.uid();
  v_artist public.artists%rowtype;
  v_photo_count integer;
BEGIN
  IF v_admin IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = v_admin AND ur.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid review decision' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_artist
  FROM public.artists
  WHERE id = p_artist_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Artist not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_artist.status NOT IN ('pending', 'suspended') THEN
    RAISE EXCEPTION 'Artist application is not awaiting review' USING ERRCODE = 'P0001';
  END IF;

  SELECT count(DISTINCT media_url) INTO v_photo_count
  FROM public.portfolio_items
  WHERE artist_id = p_artist_id
    AND media_type = 'image'
    AND media_url IS NOT NULL
    AND length(trim(media_url)) > 0;

  IF p_decision = 'approve' THEN
    IF v_photo_count < 2 THEN
      RAISE EXCEPTION 'At least two distinct portfolio photos are required' USING ERRCODE = '22023';
    END IF;

    UPDATE public.portfolio_items
    SET approved = true
    WHERE artist_id = p_artist_id
      AND media_type = 'image'
      AND media_url IS NOT NULL
      AND length(trim(media_url)) > 0;

    UPDATE public.artists
    SET status = 'active',
        rejection_reason = NULL,
        available = false,
        verified_at = now()
    WHERE id = p_artist_id
    RETURNING * INTO v_artist;
  ELSE
    IF length(trim(coalesce(p_reason, ''))) < 3 THEN
      RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE = '22023';
    END IF;

    UPDATE public.artists
    SET status = 'suspended',
        rejection_reason = trim(p_reason),
        available = false
    WHERE id = p_artist_id
    RETURNING * INTO v_artist;
  END IF;

  INSERT INTO public.admin_audit_log(
    admin_id, action, target_type, target_id, reason, metadata
  )
  VALUES (
    v_admin,
    'artist_application_' || p_decision,
    'artist',
    p_artist_id,
    CASE WHEN p_decision = 'reject' THEN trim(p_reason) ELSE NULL END,
    jsonb_build_object('distinct_portfolio_photo_count', v_photo_count)
  );

  RETURN v_artist;
END;
$function$;
