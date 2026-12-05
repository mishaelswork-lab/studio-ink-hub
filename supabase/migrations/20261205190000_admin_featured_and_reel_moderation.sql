-- Admin-only, audited controls for featured placement and removal of published reels.
-- These functions preserve the read-only RLS posture on the underlying tables.

CREATE OR REPLACE FUNCTION public.admin_set_featured_artist(
  p_artist_id uuid,
  p_active boolean,
  p_priority integer DEFAULT 10,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS public.featured_artists
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_artist public.artists%rowtype;
  v_featured public.featured_artists%rowtype;
BEGIN
  IF v_admin IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = v_admin AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_artist_id IS NULL THEN
    RAISE EXCEPTION 'Artist is required' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_active, false) THEN
    IF p_priority IS NULL OR p_priority NOT BETWEEN 1 AND 100
       OR p_expires_at IS NULL
       OR p_expires_at <= now()
       OR p_expires_at > now() + interval '365 days' THEN
      RAISE EXCEPTION 'Featured placement details are invalid' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_artist
    FROM public.artists
    WHERE id = p_artist_id AND status = 'active' AND available IS TRUE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Only active, available artists can be featured' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.featured_artists(artist_id, active, priority, expires_at)
    VALUES (p_artist_id, true, p_priority, p_expires_at)
    ON CONFLICT (artist_id) DO UPDATE
      SET active = true, priority = EXCLUDED.priority, expires_at = EXCLUDED.expires_at
    RETURNING * INTO v_featured;

    INSERT INTO public.admin_audit_log(admin_id, action, target_type, target_id, metadata)
    VALUES (v_admin, 'artist_featured', 'artist', p_artist_id,
      jsonb_build_object('priority', p_priority, 'expires_at', p_expires_at));
  ELSE
    UPDATE public.featured_artists
    SET active = false
    WHERE artist_id = p_artist_id
    RETURNING * INTO v_featured;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Featured placement not found' USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.admin_audit_log(admin_id, action, target_type, target_id)
    VALUES (v_admin, 'featured_paused', 'artist', p_artist_id);
  END IF;

  RETURN v_featured;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_featured_artist(uuid, boolean, integer, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_featured_artist(uuid, boolean, integer, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_remove_reel(
  p_reel_id uuid,
  p_reason text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_reel public.reels%rowtype;
  v_reason text := trim(coalesce(p_reason, ''));
BEGIN
  IF v_admin IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = v_admin AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF length(v_reason) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'A removal reason is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reel FROM public.reels WHERE id = p_reel_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reel not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.reels
  SET moderation_status = 'rejected',
      moderation_reason = v_reason,
      updated_at = now()
  WHERE id = p_reel_id;

  INSERT INTO public.admin_audit_log(admin_id, action, target_type, target_id, reason, metadata)
  VALUES (v_admin, 'reel_removed', 'reel', p_reel_id, v_reason,
    jsonb_build_object('previous_status', v_reel.moderation_status));

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_remove_reel(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_remove_reel(uuid, text) TO authenticated;

COMMENT ON FUNCTION public.admin_set_featured_artist(uuid, boolean, integer, timestamptz) IS
  'Admin-only audited feature/pause action; only active, available artists can be newly featured.';
COMMENT ON FUNCTION public.admin_remove_reel(uuid, text) IS
  'Admin-only audited reel removal by changing moderation_status to rejected without deleting the record.';
