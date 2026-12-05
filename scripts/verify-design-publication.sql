-- READ-ONLY design publication verification for ArtSpace / Tartspace.
-- Run ONLY against Supabase project ufvabnxcpxhusbdgunmb.
-- The live canonical catalogue is public.designs (not daily_designs).
-- This script performs SELECTs only.

-- Confirm the canonical design schema.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'designs'
order by ordinal_position;

-- Count public and non-public designs.
select
  count(*) filter (where is_public = true) as public_designs,
  count(*) filter (where is_public = false) as unpublished_designs,
  count(*) as total_designs
from public.designs;

-- Review design table grants and RLS policies.
select
  grantee,
  privilege_type
from information_schema.table_privileges
where table_schema = 'public' and table_name = 'designs'
  and grantee in ('anon','authenticated')
order by grantee, privilege_type;

select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'designs'
order by policyname;

-- Confirm the audited admin moderation function exists.
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'admin_moderate_design';
