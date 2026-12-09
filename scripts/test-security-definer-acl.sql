\set ON_ERROR_STOP on
revoke all on function public.admin_review_artist(uuid,text,text) from public, anon;
revoke all on function public.admin_review_reel(uuid,text,text) from public, anon;
revoke all on function public.admin_write_audit(text,text,uuid,text,jsonb) from public, anon;
revoke all on function public.artist_confirm_booking(uuid) from public, anon;
revoke all on function public.artist_replace_weekly_availability(jsonb) from public, anon;
revoke all on function public.artist_resubmit_application() from public, anon;
revoke all on function public.artist_set_availability(boolean) from public, anon;
revoke all on function public.artist_update_own_profile(text,text,text,text,integer,integer,text) from public, anon;
revoke all on function public.create_booking_hold(uuid,timestamptz,timestamptz,text,text,text,text,text) from public, anon;
revoke all on function public.get_my_artist_profile() from public, anon;
revoke all on function public.has_role(uuid,public.app_role) from public, anon;
revoke all on function public.is_artist_blocked(uuid) from public, anon;
revoke all on function public.toggle_artist_block(uuid) from public, anon;

grant execute on function public.admin_review_artist(uuid,text,text) to authenticated, service_role;
grant execute on function public.admin_review_reel(uuid,text,text) to authenticated, service_role;
grant execute on function public.admin_write_audit(text,text,uuid,text,jsonb) to authenticated, service_role;
grant execute on function public.artist_confirm_booking(uuid) to authenticated, service_role;
grant execute on function public.artist_replace_weekly_availability(jsonb) to authenticated, service_role;
grant execute on function public.artist_resubmit_application() to authenticated, service_role;
grant execute on function public.artist_set_availability(boolean) to authenticated, service_role;
grant execute on function public.artist_update_own_profile(text,text,text,text,integer,integer,text) to authenticated, service_role;
grant execute on function public.create_booking_hold(uuid,timestamptz,timestamptz,text,text,text,text,text) to authenticated, service_role;
grant execute on function public.get_my_artist_profile() to authenticated, service_role;
grant execute on function public.has_role(uuid,public.app_role) to authenticated, service_role;
grant execute on function public.is_artist_blocked(uuid) to authenticated, service_role;
grant execute on function public.toggle_artist_block(uuid) to authenticated, service_role;

do $acl$
declare sig text;
declare signatures text[] := array[
 'public.admin_review_artist(uuid,text,text)',
 'public.admin_review_reel(uuid,text,text)',
 'public.admin_write_audit(text,text,uuid,text,jsonb)',
 'public.artist_confirm_booking(uuid)',
 'public.artist_replace_weekly_availability(jsonb)',
 'public.artist_resubmit_application()',
 'public.artist_set_availability(boolean)',
 'public.artist_update_own_profile(text,text,text,text,integer,integer,text)',
 'public.create_booking_hold(uuid,timestamp with time zone,timestamp with time zone,text,text,text,text,text)',
 'public.get_my_artist_profile()',
 'public.has_role(uuid,public.app_role)',
 'public.is_artist_blocked(uuid)',
 'public.toggle_artist_block(uuid)'
];
begin
 foreach sig in array signatures loop
  if has_function_privilege('anon',sig,'EXECUTE') then raise exception 'anon can execute %',sig; end if;
  if not has_function_privilege('authenticated',sig,'EXECUTE') then raise exception 'authenticated cannot execute required function %',sig; end if;
  if not has_function_privilege('service_role',sig,'EXECUTE') then raise exception 'service_role cannot execute %',sig; end if;
  if exists (
    select 1 from aclexplode((select proacl from pg_proc where oid=sig::regprocedure)) a
    where a.grantee=0 and a.privilege_type='EXECUTE'
  ) then raise exception 'PUBLIC can execute %',sig; end if;
 end loop;
end
$acl$;
select '13 SECURITY DEFINER ACL checks passed' as result;
