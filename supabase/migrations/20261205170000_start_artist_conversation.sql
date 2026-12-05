-- Canonical consultation start path: create a design request and participant-scoped conversation atomically.
CREATE OR REPLACE FUNCTION public.start_artist_conversation(
  p_artist_id uuid,
  p_brief text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_customer_id uuid := auth.uid();
  v_artist_user_id uuid;
  v_design_request_id uuid;
  v_conversation_id uuid;
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_artist_id IS NULL OR p_brief IS NULL OR length(trim(p_brief)) < 10 OR length(trim(p_brief)) > 4000 THEN
    RAISE EXCEPTION 'Provide a design brief between 10 and 4000 characters' USING ERRCODE = '22023';
  END IF;

  SELECT a.user_id INTO v_artist_user_id
  FROM public.artists a
  WHERE a.id = p_artist_id AND a.status = 'active'
  FOR SHARE;
  IF v_artist_user_id IS NULL THEN
    RAISE EXCEPTION 'Artist is not available for consultation' USING ERRCODE = 'P0002';
  END IF;
  IF v_artist_user_id = v_customer_id THEN
    RAISE EXCEPTION 'You cannot start a conversation with yourself' USING ERRCODE = '42501';
  END IF;
  IF private.users_blocked_between(v_customer_id, v_artist_user_id) THEN
    RAISE EXCEPTION 'This conversation is not available' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.design_requests(customer_id, artist_id, brief, reference_images)
  VALUES (v_customer_id, p_artist_id, trim(p_brief), '[]'::jsonb)
  RETURNING id INTO v_design_request_id;

  INSERT INTO public.conversations(customer_id, artist_id, design_request_id)
  VALUES (v_customer_id, p_artist_id, v_design_request_id)
  RETURNING id INTO v_conversation_id;

  RETURN v_conversation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.start_artist_conversation(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_artist_conversation(uuid, text) TO authenticated;
