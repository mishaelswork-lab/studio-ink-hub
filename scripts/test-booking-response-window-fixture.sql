\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.profiles(id uuid primary key, deletion_pending_at timestamptz);
create table public.artists(id uuid primary key, user_id uuid not null, status text not null);
create table public.bookings(
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.profiles(id),
  artist_id uuid not null references public.artists(id),
  design_request_id uuid,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  amount_minor bigint,
  currency text default 'INR',
  status text default 'pending' check(status in ('pending','held','awaiting_payment','confirmed','completed','cancelled','expired')),
  hold_expires_at timestamptz,
  idempotency_key text unique,
  created_at timestamptz default now(),
  cover_charge_paid boolean not null default false,
  check(ends_at > starts_at)
);
create table public.payments(
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id),
  provider text not null,
  provider_order_id text,
  provider_payment_id text,
  amount_minor bigint not null,
  currency text not null,
  status text default 'created',
  created_at timestamptz default now(),
  customer_id uuid,
  artist_id uuid,
  payment_type text,
  provider_signature text,
  metadata jsonb not null default '{}'::jsonb
);
