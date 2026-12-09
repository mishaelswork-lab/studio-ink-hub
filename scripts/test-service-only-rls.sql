\set ON_ERROR_STOP on
-- A permissive policy simulates a future accidental grant. The restrictive
-- deny policy must still block client roles.
create policy artist_leads_accidental_allow on public.artist_leads for all to authenticated using (true) with check (true);
insert into public.artist_leads values ('00000000-0000-4000-8000-000000000001','private lead');
set role authenticated;
do $$
begin
  begin
    perform * from public.artist_leads;
    raise exception 'authenticated SELECT unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.artist_leads values ('00000000-0000-4000-8000-000000000002','unauthorized');
    raise exception 'authenticated INSERT unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set role anon;
do $$
begin
  begin
    perform * from public.instagram_connections;
    raise exception 'anon SELECT unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
-- Backend role remains able to access internal records.
set role service_role;
select count(*) from public.artist_leads;
reset role;
do $$
declare n integer;
begin
  select count(*) into n from pg_policies
  where schemaname='public' and policyname in (
    'artist_leads_deny_client_access',
    'availability_exceptions_deny_client_access',
    'instagram_connections_deny_client_access',
    'instagram_oauth_states_deny_client_access'
  ) and permissive='RESTRICTIVE';
  if n <> 4 then raise exception 'expected four restrictive deny policies, found %',n; end if;
end $$;
select 'service-only RLS policy tests passed' as result;
