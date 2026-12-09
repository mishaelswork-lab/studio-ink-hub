-- READ ONLY post-apply verification for the three reviewed migrations.
select p.oid::regprocedure as function_signature,
       p.prosecdef as security_definer,
       p.proacl as grants,
       case when exists (
         select 1 from aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) a
         where a.grantee=0 and a.privilege_type='EXECUTE'
       ) then 'FAIL: PUBLIC execute' else 'PASS: no PUBLIC execute' end as public_execute_check,
       case when has_function_privilege('anon',p.oid,'EXECUTE')
         then 'FAIL: anon execute' else 'PASS: anon denied' end as anon_execute_check
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in (
 'admin_review_artist','admin_review_reel','admin_write_audit','artist_confirm_booking',
 'artist_replace_weekly_availability','artist_resubmit_application','artist_set_availability',
 'artist_update_own_profile','create_booking_hold','get_my_artist_profile','has_role',
 'is_artist_blocked','toggle_artist_block'
)
order by p.proname;

select tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_policies
where schemaname='public' and tablename in (
 'artist_leads','availability_exceptions','instagram_connections','instagram_oauth_states'
)
order by tablename,policyname;

select
  (select pg_get_functiondef('public.finalize_razorpay_payment(uuid,text,text)'::regprocedure)
    ilike '%appointment slot is no longer available%') as razorpay_overlap_guard_present,
  (select pg_get_functiondef('public.finalize_razorpay_payment(uuid,text,text)'::regprocedure)
    ilike '%hold_expires_at <= now()%') as razorpay_expiry_guard_present,
  (select pg_get_functiondef('public.admin_review_artist(uuid,text,text)'::regprocedure)
    ilike '%Administrators cannot review their own artist application%') as admin_self_review_guard_present,
  (select pg_get_functiondef('public.admin_review_reel(uuid,text,text)'::regprocedure)
    ilike '%Administrators cannot moderate their own reels%') as admin_self_reel_guard_present;
