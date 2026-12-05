-- Admin-only moderation for new portfolio items added by already-active artists.
-- New media remains private until this audited decision approves it.

-- Track rejected items separately so they do not reappear as pending forever.
ALTER TABLE public.portfolio_items
  ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'pending';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.portfolio_items'::regclass
      AND conname = 'portfolio_items_moderation_status_check'
  ) THEN
    ALTER TABLE public.portfolio_items
      ADD CONSTRAINT portfolio_items_moderation_status_check
      CHECK (moderation_status IN ('pending', 'approved', 'rejected'));
  END IF;
END;
$$;

UPDATE public.portfolio_items
SET moderation_status = CASE WHEN approved IS TRUE THEN 'approved' ELSE 'pending' END;

CREATE OR REPLACE FUNCTION public.admin_review_portfolio_item(
  p_item_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_item public.portfolio_items%rowtype;
  v_reason text := trim(coalesce(p_reason, ''));
BEGIN
  IF v_admin IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = v_admin AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid portfolio moderation decision' USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'reject' AND length(v_reason) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE = '22023';
  END IF;

  SELECT pi.* INTO v_item
  FROM public.portfolio_items pi
  JOIN public.artists a ON a.id = pi.artist_id
  WHERE pi.id = p_item_id AND a.status = 'active'
  FOR UPDATE OF pi;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending portfolio item for an active artist not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_item.moderation_status <> 'pending' OR v_item.approved IS TRUE THEN
    RAISE EXCEPTION 'Portfolio item is not pending moderation' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.portfolio_items
  SET approved = (p_decision = 'approve'),
      moderation_status = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END
  WHERE id = p_item_id;

  INSERT INTO public.admin_audit_log(admin_id, action, target_type, target_id, reason, metadata)
  VALUES (
    v_admin,
    'portfolio_item_' || CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
    'portfolio_item',
    p_item_id,
    CASE WHEN p_decision = 'reject' THEN v_reason ELSE NULL END,
    jsonb_build_object('artist_id', v_item.artist_id)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_portfolio_item(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_portfolio_item(uuid, text, text) TO authenticated;

COMMENT ON FUNCTION public.admin_review_portfolio_item(uuid, text, text) IS
  'Admin-only audited approval or rejection of pending portfolio items belonging to active artists.';
