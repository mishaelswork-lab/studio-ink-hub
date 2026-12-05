-- READ-ONLY launch verification for ArtSpace / Tartspace.
-- Run ONLY against Supabase project ufvabnxcpxhusbdgunmb.
-- This script performs SELECTs only; it does not create test users or mutate production data.

-- 1) Confirm the canonical tables used by public discovery exist.
select
  to_regclass('public.artists') as artists,
  to_regclass('public.designs') as designs,
  to_regclass('public.portfolio_items') as portfolio_items,
  to_regclass('public.featured_artists') as featured_artists,
  to_regclass('public.reels') as reels,
  to_regclass('public.reviews') as reviews;

-- 2) Confirm public discovery data volume (zero is valid before launch seeding).
select
  (select count(*) from public.artists where status = 'active' and available = true) as active_available_artists,
  (select count(*) from public.designs where is_public = true) as public_designs,
  (select count(*) from public.portfolio_items where approved = true) as approved_portfolio_items,
  (select count(*) from public.featured_artists where active = true and expires_at > now()) as active_paid_features,
  (select count(*) from public.reels where moderation_status = 'approved') as approved_reels,
  (select count(*) from public.reviews where status = 'approved') as approved_reviews;

-- 3) Confirm RLS is enabled on the public catalogue and private user-data tables.
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'artists','designs','portfolio_items','featured_artists','reels','reviews',
    'profiles','bookings','conversations','messages','design_requests',
    'payments','memberships','favorites','user_roles','content_reports','user_blocks'
  )
order by c.relname;

-- 4) Review the actual RLS policies for discovery and sensitive data.
select tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'artists','designs','portfolio_items','featured_artists','reels','reviews',
    'profiles','bookings','conversations','messages','design_requests',
    'payments','memberships','favorites','user_roles','content_reports','user_blocks'
  )
order by tablename, policyname;

-- 5) Confirm private media bucket configuration.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where name in ('portfolio-private','portfolio-reels')
order by name;

-- 6) Review storage.objects policies for the private media buckets.
select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and (
    qual ilike '%portfolio-private%' or with_check ilike '%portfolio-private%'
    or qual ilike '%portfolio-reels%' or with_check ilike '%portfolio-reels%'
  )
order by policyname;
