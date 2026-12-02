-- Run through the privileged database data-query tool, not as a migration.
-- All synthetic profiles, audit entries and counter changes are rolled back.
BEGIN;
LOCK TABLE public.artists, public.artist_state_og_counters IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE
  first_id uuid;
  inserted_id uuid;
  allocated integer;
  i integer;
  owners uuid[];
BEGIN
  SELECT array_agg(id) INTO owners FROM (
    SELECT u.id FROM auth.users u
    WHERE NOT EXISTS(SELECT 1 FROM public.artists a WHERE a.user_id = u.id)
    LIMIT 4
  ) AS test_owners;
  IF coalesce(array_length(owners, 1), 0) < 4 THEN
    RAISE EXCEPTION 'Four existing accounts without artist profiles are required for this rollback-only test';
  END IF;
  IF EXISTS (SELECT 1 FROM public.artists WHERE state IN ('Kerala', 'Karnataka')) THEN
    RAISE EXCEPTION 'Choose unused test states before running the OG boundary test';
  END IF;

  INSERT INTO public.artist_state_og_counters(state, signup_count)
  VALUES ('Kerala', 0), ('Karnataka', 0)
  ON CONFLICT(state) DO UPDATE SET signup_count = 0;

  INSERT INTO public.artists(user_id, name, state, og_state_rank)
  VALUES (owners[1], 'OG rollback test first', ' kerala ', 999)
  RETURNING id, og_state_rank INTO first_id, allocated;
  IF allocated <> 1 THEN RAISE EXCEPTION 'Server must allocate rank 1, ignoring supplied rank 999'; END IF;
  IF (SELECT state FROM public.artists WHERE id = first_id) <> 'Kerala' THEN
    RAISE EXCEPTION 'State must be normalized';
  END IF;

  FOR i IN 2..150 LOOP
    INSERT INTO public.artists(user_id, name, state)
    VALUES (owners[2], 'OG rollback test boundary', 'Kerala')
    RETURNING id, og_state_rank INTO inserted_id, allocated;
    IF allocated <> i THEN RAISE EXCEPTION 'Unexpected position at signup %', i; END IF;
    DELETE FROM public.artists WHERE id = inserted_id;
  END LOOP;
  IF allocated <> 150 THEN RAISE EXCEPTION 'The 150th signup must retain OG eligibility'; END IF;

  INSERT INTO public.artists(user_id, name, state)
  VALUES (owners[3], 'OG rollback test other state', 'Karnataka')
  RETURNING og_state_rank INTO allocated;
  IF allocated <> 1 THEN RAISE EXCEPTION 'Each state must start at rank 1 independently'; END IF;

  BEGIN
    UPDATE public.artists SET og_state_rank = 2 WHERE id = first_id;
    RAISE EXCEPTION 'Expected rank tampering to be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.artists SET state = 'Karnataka' WHERE id = first_id;
    RAISE EXCEPTION 'Expected allocated-state changes to be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.artists SET name = 'OG rollback test edited' WHERE id = first_id;
  IF (SELECT og_state_rank FROM public.artists WHERE id = first_id) <> 1 THEN
    RAISE EXCEPTION 'Normal profile edits must preserve the OG position';
  END IF;

  DELETE FROM public.artists WHERE id = first_id;
  INSERT INTO public.artists(user_id, name, state)
  VALUES (owners[2], 'OG rollback test after deletion', 'Kerala')
  RETURNING og_state_rank INTO allocated;
  IF allocated <> 151 THEN RAISE EXCEPTION 'Deleted profiles must not release OG slots'; END IF;

  INSERT INTO public.artists(user_id, name, og_state_rank)
  VALUES (owners[4], 'OG rollback test legacy', 1)
  RETURNING id, og_state_rank INTO inserted_id, allocated;
  IF allocated IS NOT NULL THEN RAISE EXCEPTION 'Unknown states must not receive invented eligibility'; END IF;
  UPDATE public.artists SET state = 'Karnataka' WHERE id = inserted_id
  RETURNING og_state_rank INTO allocated;
  IF allocated <> 2 THEN RAISE EXCEPTION 'Legacy artists may choose their state once'; END IF;

  BEGIN
    INSERT INTO public.artists(user_id, name, state)
    VALUES (owners[1], 'OG rollback invalid state', 'Not a state');
    RAISE EXCEPTION 'Expected invalid state rejection';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  IF has_table_privilege('anon', 'public.artist_state_og_counters', 'SELECT')
     OR has_table_privilege('authenticated', 'public.artist_state_og_counters', 'UPDATE')
     OR has_function_privilege('authenticated', 'public.assign_artist_og_state_rank()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Clients must not read or alter OG allocation counters or invoke the allocator';
  END IF;
END;
$$;
ROLLBACK;