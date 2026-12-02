-- Rollback-only checks: no lasting designs, visibility changes or audit records.
BEGIN;
DO $$
DECLARE
  admin_uid uuid;
  customer_uid uuid;
  artist_uid uuid;
  caller uuid;
  private_id uuid := gen_random_uuid();
  public_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  draft_inactive_id uuid := gen_random_uuid();
  fixture_ids uuid[];
BEGIN
  SELECT user_id INTO admin_uid FROM public.user_roles WHERE role='admin' LIMIT 1;
  SELECT user_id INTO artist_uid FROM public.user_roles r WHERE role='artist'
    AND NOT EXISTS (SELECT 1 FROM public.user_roles a WHERE a.user_id=r.user_id AND a.role='admin') LIMIT 1;
  SELECT user_id INTO customer_uid FROM public.user_roles r WHERE role='customer'
    AND NOT EXISTS (SELECT 1 FROM public.user_roles a WHERE a.user_id=r.user_id AND a.role IN ('admin','artist')) LIMIT 1;
  IF admin_uid IS NULL OR customer_uid IS NULL OR artist_uid IS NULL THEN RAISE EXCEPTION 'Real role fixtures missing'; END IF;
  INSERT INTO public.daily_designs(id,external_id,image_url) VALUES(private_id,'visibility-test:'||private_id,'https://example.org/design.jpg');
  IF (SELECT published OR NOT active FROM public.daily_designs WHERE id=private_id) THEN RAISE EXCEPTION 'New import defaults wrong'; END IF;
  INSERT INTO public.daily_designs(id,external_id,image_url,published,active) VALUES
    (public_id,'visibility-test:'||public_id,'https://example.org/design.jpg',true,true),
    (inactive_id,'visibility-test:'||inactive_id,'https://example.org/design.jpg',true,false),
    (draft_inactive_id,'visibility-test:'||draft_inactive_id,'https://example.org/design.jpg',false,false);
  fixture_ids := ARRAY[private_id,public_id,inactive_id,draft_inactive_id];
  FOREACH caller IN ARRAY ARRAY[NULL::uuid,customer_uid,artist_uid] LOOP
    PERFORM set_config('request.jwt.claim.sub',COALESCE(caller::text,''),true);
    PERFORM set_config('request.jwt.claim.role',CASE WHEN caller IS NULL THEN 'anon' ELSE 'authenticated' END,true);
    IF caller IS NULL THEN EXECUTE 'SET LOCAL ROLE anon'; ELSE EXECUTE 'SET LOCAL ROLE authenticated'; END IF;
    IF (SELECT count(*) FROM public.daily_designs WHERE id=ANY(fixture_ids))<>1 THEN RAISE EXCEPTION 'Private design exposed'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.daily_designs WHERE id=public_id) THEN RAISE EXCEPTION 'Published active design missing'; END IF;
    IF caller IS NOT NULL THEN
      UPDATE public.daily_designs SET published=true WHERE id=private_id;
      IF FOUND THEN RAISE EXCEPTION 'Nonadmin published design'; END IF;
      BEGIN
        INSERT INTO public.daily_designs(external_id,image_url,published) VALUES('visibility-test:forged','https://example.org/design.jpg',true);
        RAISE EXCEPTION 'Nonadmin created public design';
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END;
    END IF;
    EXECUTE 'RESET ROLE';
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub',admin_uid::text,true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF (SELECT count(*) FROM public.daily_designs WHERE id=ANY(fixture_ids))<>4 THEN RAISE EXCEPTION 'Admin full access lost'; END IF;
  UPDATE public.daily_designs SET published=true WHERE id=private_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Admin publishing failed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.change_audit_log WHERE record_id=private_id AND operation='UPDATE' AND changed_by=admin_uid AND new_values->>'published'='true') THEN RAISE EXCEPTION 'Admin publication audit missing'; END IF;
  UPDATE public.daily_designs SET active=false WHERE id=public_id;
  EXECUTE 'RESET ROLE';
  -- Existing RSS upserts omit visibility fields, so they cannot republish a hidden design.
  INSERT INTO public.daily_designs(external_id,image_url,description) VALUES('visibility-test:'||public_id,'https://example.org/design.jpg','Refreshed')
    ON CONFLICT(external_id) DO UPDATE SET image_url=EXCLUDED.image_url,description=EXCLUDED.description;
  IF (SELECT active FROM public.daily_designs WHERE id=public_id) THEN RAISE EXCEPTION 'Import reactivated design'; END IF;
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claim.role','anon',true);
  EXECUTE 'SET LOCAL ROLE anon';
  IF EXISTS (SELECT 1 FROM public.daily_designs WHERE id=public_id) THEN RAISE EXCEPTION 'Deactivated design public'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.daily_designs WHERE id=private_id) THEN RAISE EXCEPTION 'Admin-published design not public'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE NOTICE 'PASS: defaults; four visibility combinations; guest/customer/artist read and write boundaries; admin full access/publish/deactivate; actor-bound audit; import preservation';
END $$;
ROLLBACK;