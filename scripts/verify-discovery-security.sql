-- Privileged rollback-only role regression. Execute with the database query tool.
-- No lasting profiles, promotions, roles, media changes, or audit entries.
BEGIN;
DO $$
DECLARE
  admin_uid uuid;
  owner_uid uuid;
  pending_uid uuid;
  customer_uid uuid;
  media_owner_uid uuid;
  published_id uuid := gen_random_uuid();
  pending_id uuid := gen_random_uuid();
  active_id uuid := gen_random_uuid();
  future_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  expired_id uuid := gen_random_uuid();
  pending_feature_id uuid := gen_random_uuid();
  fixture_ids uuid[];
  caller uuid;
  total_media integer;
  visible_media integer;
  expected_media integer;
BEGIN
  SELECT user_id INTO admin_uid FROM public.user_roles WHERE role='admin' LIMIT 1;
  SELECT id INTO owner_uid FROM auth.users u WHERE
    NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=u.id AND r.role='admin')
    AND NOT EXISTS (SELECT 1 FROM public.artists a WHERE a.user_id=u.id) LIMIT 1;
  SELECT id INTO pending_uid FROM auth.users u WHERE id<>owner_uid AND
    NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=u.id AND r.role='admin')
    AND NOT EXISTS (SELECT 1 FROM public.artists a WHERE a.user_id=u.id) LIMIT 1;
  SELECT id INTO customer_uid FROM auth.users u WHERE id NOT IN (owner_uid,pending_uid)
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=u.id AND r.role IN ('admin','artist'))
    AND NOT EXISTS (SELECT 1 FROM public.artists a WHERE a.user_id=u.id)
    AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='reels-videos' AND o.owner_id=u.id::text) LIMIT 1;
  IF admin_uid IS NULL OR owner_uid IS NULL OR pending_uid IS NULL OR customer_uid IS NULL THEN
    RAISE EXCEPTION 'Fixtures require an admin and three ordinary accounts without artist profiles';
  END IF;
  SELECT count(*) INTO total_media FROM storage.objects WHERE bucket_id='reels-videos';
  IF total_media=0 THEN RAISE EXCEPTION 'Owner-listing regression requires existing media'; END IF;
  SELECT a.user_id INTO media_owner_uid FROM storage.objects o JOIN public.artists a
    ON a.id::text=(storage.foldername(o.name))[2]
    WHERE o.bucket_id='reels-videos' LIMIT 1;
  IF media_owner_uid IS NULL THEN
    SELECT u.id INTO media_owner_uid FROM storage.objects o JOIN auth.users u
      ON u.id::text=o.owner_id WHERE o.bucket_id='reels-videos' LIMIT 1;
  END IF;
  IF media_owner_uid IS NULL THEN RAISE EXCEPTION 'Existing media ownership could not be mapped'; END IF;

  PERFORM set_config('request.jwt.claim.sub',admin_uid::text,true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  INSERT INTO public.user_roles(user_id,role) VALUES (owner_uid,'artist'),(pending_uid,'artist')
    ON CONFLICT (user_id,role) DO NOTHING;
  INSERT INTO public.artists(id,user_id,name,portfolio_images,available)
    VALUES (published_id,owner_uid,'Discovery rollback published',ARRAY['https://example.org/a.jpg','https://example.org/b.jpg'],false),
           (pending_id,pending_uid,'Discovery rollback pending',ARRAY['https://example.org/a.jpg','https://example.org/b.jpg'],false);
  UPDATE public.artists SET application_status='approved',available=true WHERE id=published_id;
  INSERT INTO public.featured_artists(id,artist_id,active,expires_at) VALUES
    (active_id,published_id,true,NULL),
    (future_id,published_id,true,now()+interval '1 day'),
    (inactive_id,published_id,false,NULL),
    (expired_id,published_id,true,now()-interval '1 day'),
    (pending_feature_id,pending_id,true,NULL);
  fixture_ids:=ARRAY[active_id,future_id,inactive_id,expired_id,pending_feature_id];

  -- Guests, customers, published artists and pending artists receive the same
  -- public promotions; owning the pending artist cannot bypass publication.
  FOREACH caller IN ARRAY ARRAY[NULL::uuid,customer_uid,owner_uid,pending_uid] LOOP
    PERFORM set_config('request.jwt.claim.sub',COALESCE(caller::text,''),true);
    PERFORM set_config('request.jwt.claim.role',CASE WHEN caller IS NULL THEN 'anon' ELSE 'authenticated' END,true);
    SELECT count(*) INTO expected_media FROM storage.objects
      WHERE bucket_id='reels-videos' AND public.can_write_media(name);
    IF caller IS NULL THEN EXECUTE 'SET LOCAL ROLE anon'; ELSE EXECUTE 'SET LOCAL ROLE authenticated'; END IF;
    IF (SELECT count(*) FROM public.featured_artists WHERE id=ANY(fixture_ids))<>2 THEN
      RAISE EXCEPTION 'Public promotion boundary failed'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.featured_artists WHERE id=active_id) THEN
      RAISE EXCEPTION 'Active non-expiring promotion lost'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.featured_artists WHERE id=future_id) THEN
      RAISE EXCEPTION 'Active unexpired promotion lost'; END IF;
    IF EXISTS (SELECT 1 FROM public.featured_artists WHERE id IN (inactive_id,expired_id,pending_feature_id)) THEN
      RAISE EXCEPTION 'Inactive, expired or pending artist promotion exposed'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.daily_designs) THEN
      RAISE EXCEPTION 'Existing public design browsing lost'; END IF;
    IF (SELECT count(*) FROM storage.objects WHERE bucket_id='reels-videos')<>expected_media THEN
      RAISE EXCEPTION 'Guest or caller can list unrelated media'; END IF;
    EXECUTE 'RESET ROLE';
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub',admin_uid::text,true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  UPDATE public.artists SET available=false WHERE id=published_id;
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claim.role','anon',true);
  EXECUTE 'SET LOCAL ROLE anon';
  IF EXISTS (SELECT 1 FROM public.featured_artists WHERE id=ANY(fixture_ids)) THEN
    RAISE EXCEPTION 'Unavailable artist promotion exposed'; END IF;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.sub',admin_uid::text,true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF (SELECT count(*) FROM public.featured_artists WHERE id=ANY(fixture_ids))<>5 THEN
    RAISE EXCEPTION 'Admin full promotion access lost'; END IF;
  UPDATE public.featured_artists SET priority=11 WHERE id=inactive_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Admin promotion editing lost'; END IF;
  IF (SELECT count(*) FROM storage.objects WHERE bucket_id='reels-videos')<>total_media THEN
    RAISE EXCEPTION 'Admin media listing lost'; END IF;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.sub',media_owner_uid::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO visible_media FROM storage.objects WHERE bucket_id='reels-videos';
  IF visible_media=0 THEN RAISE EXCEPTION 'Artist owner media listing lost'; END IF;
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='reels-videos' AND NOT public.can_write_media(name)) THEN
    RAISE EXCEPTION 'Owner can list another owner media'; END IF;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='reels-videos' AND public=true) THEN
    RAISE EXCEPTION 'Public media bucket changed'; END IF;
  RAISE NOTICE 'PASS: guest/customer/published artist/pending artist promotion boundaries; active/future/inactive/expired/pending/unavailable cases; admin reads and edits; owner/admin media listing; unrelated listing denied; existing designs preserved; public bucket retained';
END $$;
ROLLBACK;