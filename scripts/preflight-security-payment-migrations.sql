-- READ ONLY preflight. Run against the approved Tartspace project before migration approval.
select
  current_database() as database_name,
  current_setting('server_version') as postgres_version,
  (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname='finalize_razorpay_payment'
     and pg_get_function_identity_arguments(p.oid)='p_payment_id uuid, p_provider_payment_id text, p_provider_signature text') as finalizer_present,
  to_regclass('public.bookings') is not null as bookings_present,
  to_regclass('public.payments') is not null as payments_present,
  to_regclass('public.artists') is not null as artists_present,
  to_regclass('public.artist_leads') is not null as artist_leads_present,
  to_regclass('public.availability_exceptions') is not null as availability_exceptions_present,
  to_regclass('public.instagram_connections') is not null as instagram_connections_present,
  to_regclass('public.instagram_oauth_states') is not null as instagram_oauth_states_present;

-- Snapshot current function definitions and grants for the approval/rollback record.
select p.oid::regprocedure as function_signature,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       p.proacl as grants,
       pg_get_functiondef(p.oid) as current_definition
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.proname in (
    'finalize_razorpay_payment','admin_review_artist','admin_review_reel',
    'admin_write_audit','artist_confirm_booking','artist_replace_weekly_availability',
    'artist_resubmit_application','artist_set_availability','artist_update_own_profile',
    'create_booking_hold','get_my_artist_profile','has_role','is_artist_blocked','toggle_artist_block'
  )
order by p.proname;

-- Snapshot policies/grants on backend-only tables.
select c.relname as table_name,c.relrowsecurity as rls_enabled,c.relforcerowsecurity as force_rls,
       coalesce(array_agg(p.policyname) filter(where p.policyname is not null),'{}') as policies
from pg_class c join pg_namespace n on n.oid=c.relnamespace
left join pg_policies p on p.schemaname=n.nspname and p.tablename=c.relname
where n.nspname='public' and c.relname in (
  'artist_leads','availability_exceptions','instagram_connections','instagram_oauth_states'
)
group by c.relname,c.relrowsecurity,c.relforcerowsecurity order by c.relname;
