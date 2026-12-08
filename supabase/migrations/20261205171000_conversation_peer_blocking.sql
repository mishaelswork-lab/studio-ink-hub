-- Conversation participants can block/unblock their peer regardless of which side they are on.
CREATE OR REPLACE FUNCTION public.get_conversation_block_state(p_conversation_id uuid)
RETURNS TABLE(blocked_by_me boolean, blocked_by_peer boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_customer_id uuid;
  v_artist_user_id uuid;
  v_peer_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT c.customer_id, a.user_id
  INTO v_customer_id, v_artist_user_id
  FROM public.conversations c
  JOIN public.artists a ON a.id = c.artist_id
  WHERE c.id = p_conversation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_user_id = v_customer_id THEN
    v_peer_id := v_artist_user_id;
  ELSIF v_user_id = v_artist_user_id THEN
    v_peer_id := v_customer_id;
  ELSE
    RAISE EXCEPTION 'Not a conversation participant' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY SELECT
    EXISTS (SELECT 1 FROM public.user_blocks WHERE blocker_id = v_user_id AND blocked_id = v_peer_id),
    EXISTS (SELECT 1 FROM public.user_blocks WHERE blocker_id = v_peer_id AND blocked_id = v_user_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_conversation_peer_block(p_conversation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_customer_id uuid;
  v_artist_user_id uuid;
  v_peer_id uuid;
  v_deleted integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT c.customer_id, a.user_id
  INTO v_customer_id, v_artist_user_id
  FROM public.conversations c
  JOIN public.artists a ON a.id = c.artist_id
  WHERE c.id = p_conversation_id
  FOR UPDATE OF c;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_user_id = v_customer_id THEN
    v_peer_id := v_artist_user_id;
  ELSIF v_user_id = v_artist_user_id THEN
    v_peer_id := v_customer_id;
  ELSE
    RAISE EXCEPTION 'Not a conversation participant' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.user_blocks
  WHERE blocker_id = v_user_id AND blocked_id = v_peer_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  IF v_deleted > 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public.user_blocks(blocker_id, blocked_id)
  VALUES (v_user_id, v_peer_id)
  ON CONFLICT (blocker_id, blocked_id) DO NOTHING;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.get_conversation_block_state(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.toggle_conversation_peer_block(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_conversation_block_state(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_conversation_peer_block(uuid) TO authenticated;
