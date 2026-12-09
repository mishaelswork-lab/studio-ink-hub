-- Disposable PostgreSQL 17 fixture aligned to the live Tartspace payment columns.
do $roles$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $roles$;
create extension if not exists pgcrypto;
create table public.artists (
 id uuid primary key default gen_random_uuid(), user_id uuid, slug text not null,
 bio text, styles text[] default '{}'::text[], studio_name text, city text default 'Bengaluru',
 country text default 'India', currency text default 'INR', status text default 'pending',
 verified_at timestamptz, created_at timestamptz default now(), name text, specialty text,
 hourly_rate integer not null default 1500, experience_years integer not null default 0,
 avatar_url text, available boolean not null default false, rejection_reason text
);
create table public.bookings (
 id uuid primary key default gen_random_uuid(), customer_id uuid, artist_id uuid not null references public.artists(id),
 design_request_id uuid, starts_at timestamptz not null, ends_at timestamptz not null,
 amount_minor bigint, currency text default 'INR', status text default 'pending',
 hold_expires_at timestamptz, idempotency_key text unique, created_at timestamptz default now(),
 cover_charge_paid boolean not null default false, check (ends_at > starts_at),
 check (status in ('pending','held','awaiting_payment','confirmed','completed','cancelled','expired'))
);
create table public.payments (
 id uuid primary key default gen_random_uuid(), booking_id uuid references public.bookings(id),
 provider text not null, provider_order_id text unique, provider_payment_id text unique,
 amount_minor bigint not null, currency text not null, status text default 'created',
 created_at timestamptz default now(), customer_id uuid, artist_id uuid references public.artists(id),
 payment_type text, provider_signature text, metadata jsonb not null default '{}'::jsonb
);
create table public.memberships (
 id uuid primary key default gen_random_uuid(), user_id uuid not null, plan text not null default 'premium',
 amount numeric not null default 0, currency text not null default 'INR',
 status text not null default 'pending', started_at timestamptz not null default now(),
 expires_at timestamptz, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.featured_artists (
 id uuid primary key default gen_random_uuid(), artist_id uuid not null unique references public.artists(id),
 active boolean not null default false, priority integer not null default 1,
 expires_at timestamptz not null, created_at timestamptz not null default now()
);
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
