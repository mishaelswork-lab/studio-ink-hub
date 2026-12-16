BEGIN;

DO $$
DECLARE
  v_admin uuid := '00000000-0000-4000-8000-000000000011';
  v_non_admin uuid := '00000000-0000-4000-8000-000000000014';
  v_pending uuid := '10000000-0000-4000-8000-000000000001';
  v_active uuid := '10000000-0000-4000-8000-000000000002';
  v_rejected uuid := '10000000-0000-4000-8000-000000000003';
  v_item_approved uuid;
  v_item_rejected uuid;
  v_count integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

  -- Duplicate image rows and a video must not satisfy the two-distinct-photo gate.
  BEGIN
    PERFORM public.admin_review_artist(v_pending, 'approve', NULL);
    RAISE EXCEPTION 'Approval should reject duplicate images and video-only evidence';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  INSERT INTO public.portfolio_items (artist_id, media_url, media_type, approved)
  VALUES (v_pending, 'private/second.jpg', 'image', false);

  PERFORM public.admin_review_artist(v_pending, 'approve', NULL);
  IF (SELECT status FROM public.artists WHERE id = v_pending) <> 'active' THEN
    RAISE EXCEPTION 'Valid artist application was not activated';
  END IF;
  IF (SELECT count(*) FROM public.portfolio_items WHERE artist_id = v_pending AND media_type = 'image' AND approved IS TRUE) <> 3 THEN
    RAISE EXCEPTION 'All distinct image portfolio items should be approved';
  END IF;
  IF (SELECT approved FROM public.portfolio_items WHERE artist_id = v_pending AND media_type = 'video') IS TRUE THEN
    RAISE EXCEPTION 'Video item must not be auto-approved as a portfolio photo';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.artists WHERE id = v_pending AND verified_at IS NOT NULL AND available IS FALSE) THEN
    RAISE EXCEPTION 'Artist approval must stamp verification and keep availability off';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.admin_audit_log WHERE target_id = v_pending AND action = 'artist_application_approve') THEN
    RAISE EXCEPTION 'Artist approval audit record missing';
  END IF;

  -- Rejection requires a reason and leaves the artist unavailable.
  PERFORM public.admin_review_artist(v_rejected, 'reject', 'Please provide clearer portfolio evidence');
  IF NOT EXISTS (SELECT 1 FROM public.artists WHERE id = v_rejected AND status = 'suspended' AND available IS FALSE) THEN
    RAISE EXCEPTION 'Rejected artist application state is incorrect';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.admin_audit_log WHERE target_id = v_rejected AND action = 'artist_application_reject') THEN
    RAISE EXCEPTION 'Artist rejection audit record missing';
  END IF;

  -- Non-admin callers must not approve or moderate.
  PERFORM set_config('request.jwt.claim.sub', v_non_admin::text, true);
  BEGIN
    PERFORM public.admin_review_artist(v_rejected, 'approve', NULL);
    RAISE EXCEPTION 'Non-admin artist approval unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Return to admin for active-artist portfolio moderation.
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  INSERT INTO public.portfolio_items (artist_id, media_url, media_type, approved)
  VALUES (v_active, 'private/new-approved.jpg', 'image', false)
  RETURNING id INTO v_item_approved;
  INSERT INTO public.portfolio_items (artist_id, media_url, media_type, approved)
  VALUES (v_active, 'private/new-rejected.jpg', 'image', false)
  RETURNING id INTO v_item_rejected;

  IF NOT public.admin_review_portfolio_item(v_item_approved, 'approve', NULL) THEN
    RAISE EXCEPTION 'Portfolio approval returned false';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.portfolio_items WHERE id = v_item_approved AND approved IS TRUE AND moderation_status = 'approved') THEN
    RAISE EXCEPTION 'Portfolio approval state not persisted';
  END IF;

  IF NOT public.admin_review_portfolio_item(v_item_rejected, 'reject', 'Not suitable for public portfolio') THEN
    RAISE EXCEPTION 'Portfolio rejection returned false';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.portfolio_items WHERE id = v_item_rejected AND approved IS FALSE AND moderation_status = 'rejected') THEN
    RAISE EXCEPTION 'Portfolio rejection state not persisted';
  END IF;

  IF (SELECT count(*) FROM public.admin_audit_log WHERE target_id IN (v_item_approved, v_item_rejected)) <> 2 THEN
    RAISE EXCEPTION 'Portfolio moderation audit records missing';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_non_admin::text, true);
  BEGIN
    PERFORM public.admin_review_portfolio_item(v_item_approved, 'reject', 'Non-admin attempt');
    RAISE EXCEPTION 'Non-admin portfolio moderation unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  IF has_function_privilege('anon', 'public.admin_review_portfolio_item(uuid,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous users must not execute portfolio moderation RPC';
  END IF;
END;
$$;

ROLLBACK;
