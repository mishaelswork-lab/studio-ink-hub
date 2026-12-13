-- Minimal isolated schema for content_reports column-grant regression tests.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid,
  content_type text not null,
  content_id uuid not null,
  reason text not null,
  details text,
  status text not null default 'pending',
  admin_notes text,
  reviewed_by uuid,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
alter table public.content_reports enable row level security;

create policy content_reports_insert_own
on public.content_reports for insert to authenticated
with check (reporter_id = auth.uid() and status = 'pending' and reviewed_by is null);
