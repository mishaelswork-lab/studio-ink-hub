-- Free local-Supabase migration smoke test. Runs only against the ephemeral CI database.
\set ON_ERROR_STOP on

do $$
declare
  v_function regprocedure;
begin
  if to_regclass('private.user_reference_map') is null then
    raise exception 'private.user_reference_map was not created';
  end if;
  if to_regclass('private.message_report_evidence') is null then
    raise exception 'private.message_report_evidence was not created';
  end if;

  v_function := to_regprocedure('public.prepare_account_deletion(uuid)');
  if v_function is null then
    raise exception 'prepare_account_deletion(uuid) is missing';
  end if;
  if not (select prosecdef from pg_proc where oid = v_function) then
    raise exception 'prepare_account_deletion must be SECURITY DEFINER';
  end if;
  if has_function_privilege('anon', v_function, 'EXECUTE')
     or has_function_privilege('authenticated', v_function, 'EXECUTE') then
    raise exception 'prepare_account_deletion is exposed beyond service_role';
  end if;
  if not has_function_privilege('service_role', v_function, 'EXECUTE') then
    raise exception 'service_role cannot execute prepare_account_deletion';
  end if;

  v_function := to_regprocedure('public.admin_get_message_report_evidence(uuid)');
  if v_function is null then
    raise exception 'admin_get_message_report_evidence(uuid) is missing';
  end if;
  if not (select prosecdef from pg_proc where oid = v_function) then
    raise exception 'admin_get_message_report_evidence must be SECURITY DEFINER';
  end if;
  if has_function_privilege('anon', v_function, 'EXECUTE') then
    raise exception 'anonymous users can execute admin evidence RPC';
  end if;
  if not has_function_privilege('authenticated', v_function, 'EXECUTE') then
    raise exception 'authenticated role cannot reach role-checked admin evidence RPC';
  end if;

  if exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private'
      and c.relname = 'message_report_evidence'
      and (has_table_privilege('anon', c.oid, 'SELECT')
        or has_table_privilege('authenticated', c.oid, 'SELECT'))
  ) then
    raise exception 'private message evidence is directly readable by client roles';
  end if;

  if (select attnotnull from pg_attribute
      where attrelid = 'public.content_reports'::regclass
        and attname = 'reporter_id' and not attisdropped) then
    raise exception 'content_reports.reporter_id must allow account deletion';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_capture_reported_message_evidence'
      and not tgisinternal
  ) then
    raise exception 'reported-message evidence capture trigger is missing';
  end if;
end
$$;

select 'account-deletion evidence schema smoke test passed' as result;


-- Exercise evidence capture and the audited admin read path using disposable users.
insert into auth.users (
  id, aud, role, email, encrypted_password,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('10000000-0000-4000-8000-000000000001','authenticated','authenticated','customer-ci@example.invalid','',
   '{}'::jsonb,'{}'::jsonb,now(),now()),
  ('10000000-0000-4000-8000-000000000002','authenticated','authenticated','artist-ci@example.invalid','',
   '{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, display_name) values
  ('10000000-0000-4000-8000-000000000001','CI customer'),
  ('10000000-0000-4000-8000-000000000002','CI artist');

insert into public.artists(id, user_id, slug, name, status)
values ('20000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000002',
        'ci-artist-evidence-test','CI artist','active');

insert into public.conversations(id, customer_id, artist_id)
values ('30000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001');

insert into public.messages(id, conversation_id, sender_id, body, attachments)
values ('40000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000002',
        'CI message evidence fixture',
        '[{"name":"fixture.jpg","path":"private/fixture.jpg"}]'::jsonb);

insert into public.content_reports(id, reporter_id, content_type, content_id, reason)
values ('50000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
        'message',
        '40000000-0000-4000-8000-000000000001',
        'CI evidence capture test');

do $$
declare
  v_evidence private.message_report_evidence%rowtype;
begin
  select * into v_evidence from private.message_report_evidence
  where report_id = '50000000-0000-4000-8000-000000000001';
  if not found then raise exception 'Reported message evidence was not captured'; end if;
  if v_evidence.evidence_snapshot->0->>'body' <> 'CI message evidence fixture' then
    raise exception 'Evidence snapshot did not preserve message body';
  end if;
  if length(v_evidence.evidence_sha256) <> 64 then
    raise exception 'Evidence SHA-256 digest is malformed';
  end if;
  if not v_evidence.retention_hold then
    raise exception 'Reported message evidence must begin under retention hold';
  end if;
  if v_evidence.evidence_snapshot->0->'attachments' <> '[{"name":"fixture.jpg","path":"private/fixture.jpg"}]'::jsonb then
    raise exception 'Evidence snapshot did not preserve attachment metadata';
  end if;
  if v_evidence.reporter_reference_code is null or v_evidence.sender_reference_code is null then
    raise exception 'Reporter/sender durable references were not captured';
  end if;
end
$$;

insert into public.user_roles(user_id, role)
values ('10000000-0000-4000-8000-000000000002','admin');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select public.admin_get_message_report_evidence('50000000-0000-4000-8000-000000000001');
reset role;
commit;

do $$
begin
  if not exists (
    select 1 from public.admin_audit_log
    where action = 'view_message_report_evidence'
      and target_id = '50000000-0000-4000-8000-000000000001'
  ) then
    raise exception 'Admin evidence access was not audited';
  end if;
end
$$;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$
begin
  perform public.admin_get_message_report_evidence('50000000-0000-4000-8000-000000000001');
  raise exception 'Non-admin unexpectedly read preserved evidence';
exception when insufficient_privilege then
  null;
end
$$;
rollback;

-- Exercise deletion guards with synthetic users before deleting the evidence reporter.
insert into auth.users (
  id, aud, role, email, encrypted_password,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('10000000-0000-4000-8000-000000000003','authenticated','authenticated','active-booking-ci@example.invalid','',
   '{}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, display_name)
values ('10000000-0000-4000-8000-000000000003','CI active-booking customer');
insert into public.bookings(id, customer_id, artist_id, status)
values ('60000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000003',
        '20000000-0000-4000-8000-000000000001',
        'confirmed');

insert into public.payments(id, customer_id, artist_id, booking_id, status)
values ('70000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000003',
        '20000000-0000-4000-8000-000000000001',
        '60000000-0000-4000-8000-000000000001',
        'created');

do $references$
declare
  v_customer_ref text;
  v_artist_ref text;
begin
  select reference_code into v_customer_ref from private.user_reference_map
  where user_id = '10000000-0000-4000-8000-000000000003';
  select reference_code into v_artist_ref from private.user_reference_map
  where user_id = '10000000-0000-4000-8000-000000000002';
  if v_customer_ref is null or v_artist_ref is null then
    raise exception 'Signup reference trigger did not assign customer and artist references';
  end if;
  if not exists (
    select 1 from public.bookings
    where id = '60000000-0000-4000-8000-000000000001'
      and customer_reference_code = v_customer_ref
      and artist_reference_code = v_artist_ref
  ) then
    raise exception 'Booking insert did not stamp both durable user references';
  end if;
  if not exists (
    select 1 from public.payments
    where id = '70000000-0000-4000-8000-000000000001'
      and customer_reference_code = v_customer_ref
      and artist_reference_code = v_artist_ref
  ) then
    raise exception 'Payment insert did not stamp both durable user references';
  end if;
end
$references$;

begin;
set local role service_role;
do $guards$
begin
  begin
    perform public.prepare_account_deletion('10000000-0000-4000-8000-000000000003');
    raise exception 'Active customer booking deletion was unexpectedly allowed';
  exception when check_violation then
    if sqlerrm not like 'OPEN_CUSTOMER_BOOKINGS:%' then raise; end if;
  end;
end
$guards$;
reset role;
rollback;

do $guards$
begin
  if (select deletion_pending_at is not null from public.profiles
      where id = '10000000-0000-4000-8000-000000000003') then
    raise exception 'Blocked deletion changed the active-booking customer profile';
  end if;
end
$guards$;

-- The only admin in this fixture is the artist account; last-admin deletion must fail.
begin;
set local role service_role;
do $guards$
begin
  begin
    perform public.prepare_account_deletion('10000000-0000-4000-8000-000000000002');
    raise exception 'Last-admin deletion was unexpectedly allowed';
  exception when check_violation then
    if sqlerrm not like 'LAST_ADMIN_ACCOUNT:%' then raise; end if;
  end;
end
$guards$;
reset role;
rollback;

-- Exercise the database account-deletion preparation and simulate Auth removal.
begin;
set local role service_role;
select public.prepare_account_deletion('10000000-0000-4000-8000-000000000001');
reset role;
commit;

do $test$
begin
  if not exists (
    select 1 from public.profiles
    where id = '10000000-0000-4000-8000-000000000001'
      and display_name = 'Deleted account'
      and deletion_pending_at is not null
  ) then
    raise exception 'Customer profile was not anonymised before Auth deletion';
  end if;
  if not exists (select 1 from public.conversations where id = '30000000-0000-4000-8000-000000000001') then
    raise exception 'Conversation with reported message was not preserved';
  end if;
  if not exists (select 1 from public.messages where id = '40000000-0000-4000-8000-000000000001') then
    raise exception 'Reported conversation message was not preserved';
  end if;
  if not exists (
    select 1 from public.content_reports
    where id = '50000000-0000-4000-8000-000000000001' and reporter_id is null
  ) then
    raise exception 'Message report was not retained with reporter anonymised';
  end if;
end
$test$;

delete from auth.users where id = '10000000-0000-4000-8000-000000000001';

do $test$
begin
  if not exists (
    select 1 from private.user_reference_map
    where user_id = '10000000-0000-4000-8000-000000000001'
  ) then
    raise exception 'Durable user reference did not survive Auth deletion';
  end if;
  if not exists (
    select 1 from private.message_report_evidence
    where report_id = '50000000-0000-4000-8000-000000000001'
      and evidence_snapshot->0->>'body' = 'CI message evidence fixture'
  ) then
    raise exception 'Preserved evidence did not survive Auth deletion';
  end if;
  if not exists (select 1 from public.conversations where id = '30000000-0000-4000-8000-000000000001') then
    raise exception 'Reported conversation did not survive Auth deletion';
  end if;
end
$test$;

select 'account-deletion evidence capture and admin-access tests passed' as result;
