-- Minimal schema fixture matching the live Tartspace columns used directly by
-- the account-reference/evidence migration. This is an isolated local CI database.
do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then execute 'create role anon nologin'; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'create role authenticated nologin'; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then execute 'create role service_role nologin bypassrls'; end if;
end
$roles$;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  aud text,
  role text,
  email text unique,
  encrypted_password text,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create or replace function auth.uid()
returns uuid language sql stable as $auth_uid$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$auth_uid$;
grant usage on schema auth to authenticated, service_role;
grant execute on function auth.uid() to authenticated, service_role;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Test user',
  avatar_url text,
  city text,
  country text,
  chat_count integer not null default 0,
  updated_at timestamptz not null default now(),
  deletion_pending_at timestamptz
);

create table public.artists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  name text,
  slug text,
  bio text,
  styles text[] default '{}'::text[],
  studio_name text,
  city text,
  country text,
  specialty text,
  status text default 'pending',
  rejection_reason text,
  hourly_rate integer not null default 1500,
  experience_years integer not null default 0,
  avatar_url text,
  available boolean not null default false,
  verified_at timestamptz
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid,
  artist_id uuid not null,
  design_request_id uuid,
  status text not null default 'pending'
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid,
  artist_id uuid,
  booking_id uuid,
  status text not null default 'created'
);

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null,
  content_type text not null,
  content_id uuid not null,
  reason text not null,
  details text,
  status text not null default 'pending'
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.profiles(id) on delete set null,
  artist_id uuid
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  sender_id uuid,
  body text,
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null,
  role text not null
);

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid,
  action text not null,
  target_type text not null,
  target_id uuid not null,
  reason text,
  metadata jsonb not null default '{}'::jsonb
);


create table public.design_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid,
  artist_id uuid,
  design_id uuid,
  reel_url text
);
create table public.saved_designs (user_id uuid, design_id uuid);
create table public.reviews (id uuid primary key default gen_random_uuid(), customer_id uuid);
create table public.user_blocks (blocker_id uuid, blocked_id uuid);
create table public.push_subscriptions (user_id uuid);
create table public.artist_certifications (id uuid primary key default gen_random_uuid(), artist_id uuid);
create table public.portfolio_items (id uuid primary key default gen_random_uuid(), artist_id uuid);
create table public.reels (id uuid primary key default gen_random_uuid(), artist_id uuid);
create table public.designs (id uuid primary key default gen_random_uuid(), artist_id uuid);
create table public.artist_availability (id uuid primary key default gen_random_uuid(), artist_id uuid);
create table public.availability_exceptions (id uuid primary key default gen_random_uuid(), artist_id uuid);
create table public.featured_artists (id uuid primary key default gen_random_uuid(), artist_id uuid, active boolean not null default true);

create or replace function public.has_role(p_user_id uuid, p_role text)
returns boolean language sql stable as $$
  select exists (
    select 1 from public.user_roles
    where user_id = p_user_id and role = p_role
  );
$$;
