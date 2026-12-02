-- Privileged, rollback-only regression test. No schema changes or lasting records.
BEGIN;
DO $$
DECLARE
  admin_uid uuid;
  owner_uid uuid;
  pending_owner_uid uuid;
  customer_uid uuid;
  published_id uuid := gen_random_uuid();
  pending_id uuid := gen_random_uuid();
  booking_id uuid := gen_random_uuid();
  verified_id uuid := gen_random_uuid();
  unverified_id uuid := gen_random_uuid();
  pending_cert_id uuid := gen_random_uuid();
  published_review_id uuid := gen_random_uuid();
  pending_review_id uuid := gen_random_uuid();
  metric_id uuid := gen_random_uuid();
  usage_id uuid := gen_random_uuid();
  private_key text := 'security-test-' || gen_random_uuid()::text;
BEGIN
  SELECT user_id INTO admin_uid FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  SELECT id INTO owner_uid FROM auth.users u
    WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'admin')
      AND NOT EXISTS (SELECT 1 FROM public.artists a WHERE a.user_id = u.id) LIMIT 1;
  SELECT id INTO pending_owner_uid FROM auth.users u WHERE id <> owner_uid
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'admin')
    AND NOT EXISTS (SELECT 1 FROM public.artists a WHERE a.user_id = u.id) LIMIT 1;
  SELECT id INTO customer_uid FROM auth.users u WHERE id <> owner_uid AND id <> pending_owner_uid
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'admin') LIMIT 1;
  IF admin_uid IS NULL OR owner_uid IS NULL OR pending_owner_uid IS NULL OR customer_uid IS NULL THEN
    RAISE EXCEPTION 'Test requires an admin and two ordinary accounts without artist profiles';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', admin_uid::text, true);
  INSERT INTO public.platform_settings(key, value) VALUES (private_key, '{"private":true}');
  INSERT INTO public.artists(id, user_id, name, application_status, available, portfolio_images)
    VALUES (published_id, owner_uid, 'Security rollback published', 'approved', true,
      ARRAY['https://example.org/one.jpg','https://example.org/two.jpg']),
    (pending_id, pending_owner_uid, 'Security rollback pending', 'pending', false,
      ARRAY['https://example.org/one.jpg','https://example.org/two.jpg']);
  UPDATE public.artists SET application_status = 'approved', available = true WHERE id = published_id;
  INSERT INTO public.artist_certifications(id, artist_id, certification_name, verified)
    VALUES (verified_id, published_id, 'Security rollback verified', true),
      (unverified_id, published_id, 'Security rollback unverified', false),
      (pending_cert_id, pending_id, 'Security rollback pending', true);
  INSERT INTO public.bookings(id, artist_id, customer_id, customer_name, date, time, style, placement)
    VALUES (booking_id, published_id, customer_uid, 'Security rollback', '2026-12-02', '10:00', 'Tattoo', 'Arm');
  INSERT INTO public.reviews(id, booking_id, customer_id, artist_id, rating)
    VALUES (published_review_id, booking_id, customer_uid, published_id, 5);
  INSERT INTO public.bookings(id, artist_id, customer_id, customer_name, date, time, style, placement)
    VALUES (gen_random_uuid(), pending_id, customer_uid, 'Security rollback', '2026-12-02', '11:00', 'Tattoo', 'Arm')
    RETURNING id INTO booking_id;
  INSERT INTO public.reviews(id, booking_id, customer_id, artist_id, rating)
    VALUES (pending_review_id, booking_id, customer_uid, pending_id, 5);

  PERFORM set_config('request.jwt.claim.sub', '', true);
  EXECUTE 'SET LOCAL ROLE anon';
  IF EXISTS (SELECT 1 FROM public.platform_settings WHERE key = private_key) THEN
    RAISE EXCEPTION 'Guest read private settings'; END IF;
  IF (SELECT count(*) FROM public.platform_settings WHERE key IN ('pricing','limits','contact','features','content')) <> 5 THEN
    RAISE EXCEPTION 'Public settings lost'; END IF;
  IF (SELECT count(*) FROM public.artist_certifications WHERE id IN (verified_id, unverified_id, pending_cert_id)) <> 1
    OR NOT EXISTS (SELECT 1 FROM public.artist_certifications WHERE id = verified_id) THEN
    RAISE EXCEPTION 'Guest certification publication boundary failed'; END IF;
  IF (SELECT count(*) FROM public.reviews WHERE id IN (published_review_id,pending_review_id)) <> 1
    OR NOT EXISTS (SELECT 1 FROM public.reviews WHERE id = published_review_id) THEN
    RAISE EXCEPTION 'Guest review publication boundary failed'; END IF;
  INSERT INTO public.perf_metrics(id,event,value) VALUES (metric_id,'lcp',100);
  INSERT INTO public.usage_events(id,category,event,meta) VALUES (usage_id,'ai','generate-tattoo-designs','{}');
  BEGIN
    INSERT INTO public.perf_metrics(event,value,user_id) VALUES ('lcp',100,owner_uid);
    RAISE EXCEPTION 'Guest forged performance identity';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.usage_events(category,event,meta,user_id) VALUES ('ai','generate-tattoo-designs','{}',owner_uid);
    RAISE EXCEPTION 'Guest forged usage identity';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  EXECUTE 'RESET ROLE';
  IF (SELECT user_id FROM public.perf_metrics WHERE id = metric_id) IS NOT NULL
    OR (SELECT user_id FROM public.usage_events WHERE id = usage_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Guest telemetry identity must remain null'; END IF;

  PERFORM set_config('request.jwt.claim.sub', owner_uid::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF EXISTS (SELECT 1 FROM public.platform_settings WHERE key = private_key) THEN
    RAISE EXCEPTION 'Ordinary artist read private settings'; END IF;
  IF (SELECT count(*) FROM public.artist_certifications WHERE id IN (verified_id,unverified_id,pending_cert_id)) <> 2 THEN
    RAISE EXCEPTION 'Owner cannot review own credentials'; END IF;
  IF (SELECT count(*) FROM public.reviews WHERE id IN (published_review_id,pending_review_id)) <> 1 THEN
    RAISE EXCEPTION 'Artist cannot read own reviews'; END IF;
  metric_id := gen_random_uuid(); usage_id := gen_random_uuid();
  INSERT INTO public.perf_metrics(id,event,value) VALUES (metric_id,'lcp',100);
  INSERT INTO public.usage_events(id,category,event,meta) VALUES (usage_id,'ai','generate-tattoo-designs','{}');
  BEGIN
    INSERT INTO public.perf_metrics(event,value,user_id) VALUES ('lcp',100,customer_uid);
    RAISE EXCEPTION 'Artist forged performance identity';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.usage_events(category,event,meta,user_id) VALUES ('ai','generate-tattoo-designs','{}',customer_uid);
    RAISE EXCEPTION 'Artist forged usage identity';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  EXECUTE 'RESET ROLE';
  IF (SELECT user_id FROM public.perf_metrics WHERE id = metric_id) IS DISTINCT FROM owner_uid
    OR (SELECT user_id FROM public.usage_events WHERE id = usage_id) IS DISTINCT FROM owner_uid THEN
    RAISE EXCEPTION 'Authenticated telemetry must default to caller'; END IF;

  PERFORM set_config('request.jwt.claim.sub', pending_owner_uid::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT EXISTS (SELECT 1 FROM public.artist_certifications WHERE id = pending_cert_id) THEN
    RAISE EXCEPTION 'Pending artist cannot read own credentials'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.reviews WHERE id = pending_review_id) THEN
    RAISE EXCEPTION 'Pending artist cannot read own reviews'; END IF;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.sub', customer_uid::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF (SELECT count(*) FROM public.artist_certifications WHERE id IN (verified_id,unverified_id,pending_cert_id)) <> 1 THEN
    RAISE EXCEPTION 'Customer read private credentials'; END IF;
  IF (SELECT count(*) FROM public.reviews WHERE id IN (published_review_id,pending_review_id)) <> 2 THEN
    RAISE EXCEPTION 'Customer cannot read own reviews'; END IF;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.sub', admin_uid::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT EXISTS (SELECT 1 FROM public.platform_settings WHERE key = private_key) THEN
    RAISE EXCEPTION 'Admin cannot read private settings'; END IF;
  IF (SELECT count(*) FROM public.artist_certifications WHERE id IN (verified_id,unverified_id,pending_cert_id)) <> 3 THEN
    RAISE EXCEPTION 'Admin certification access lost'; END IF;
  IF (SELECT count(*) FROM public.reviews WHERE id IN (published_review_id,pending_review_id)) <> 2 THEN
    RAISE EXCEPTION 'Admin review access lost'; END IF;
  EXECUTE 'RESET ROLE';
END $$;
ROLLBACK;