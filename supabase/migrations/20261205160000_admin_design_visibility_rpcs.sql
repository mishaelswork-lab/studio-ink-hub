-- Admin-only design visibility management against the canonical public.designs table.
-- Listing and writes stay behind SECURITY DEFINER RPCs; public table reads remain policy-scoped.
CREATE OR REPLACE FUNCTION public.admin_list_designs()
RETURNS TABLE (
  id uuid,
  title text,
  description text,
  style text,
  placement text,
  image_url text,
  is_public boolean,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT d.id, d.title, d.description, d.style, d.placement, d.image_url,
         COALESCE(d.is_public, false), d.created_at
  FROM public.designs d
  ORDER BY d.created_at DESC NULLS LAST;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_design_visibility(
  p_design_id uuid,
  p_is_public boolean,
  p_reason text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_old_public boolean;
BEGIN
  IF v_admin IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = v_admin AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(is_public, false) INTO v_old_public
  FROM public.designs WHERE id = p_design_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_old_public = p_is_public THEN RETURN true; END IF;

  UPDATE public.designs SET is_public = p_is_public WHERE id = p_design_id;
  INSERT INTO public.admin_audit_log(action, target_type, target_id, admin_id, reason, metadata)
  VALUES (
    CASE WHEN p_is_public THEN 'design_published' ELSE 'design_unpublished' END,
    'design', p_design_id, v_admin, NULLIF(trim(p_reason), ''),
    jsonb_build_object('previous_is_public', v_old_public, 'is_public', p_is_public)
  );
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_designs() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_design_visibility(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_designs() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_design_visibility(uuid, boolean, text) TO authenticated;
