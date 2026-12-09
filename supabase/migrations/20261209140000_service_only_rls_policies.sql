-- Explicitly document that these internal tables are backend-only.
-- RLS is already enabled and no client grants exist; restrictive deny policies
-- preserve that boundary even if a future permissive policy is accidentally added.
do $$
declare
  t text;
begin
  foreach t in array array[
    'artist_leads',
    'availability_exceptions',
    'instagram_connections',
    'instagram_oauth_states'
  ] loop
    execute format(
      'create policy %I on public.%I as restrictive for all to anon, authenticated using (false) with check (false)',
      t || '_deny_client_access',
      t
    );
  end loop;
end
$$;
