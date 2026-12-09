do $roles$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $roles$;
create table public.artist_leads(id uuid primary key, artist_name text not null);
create table public.availability_exceptions(id uuid primary key, artist_id uuid not null);
create table public.instagram_connections(id uuid primary key, user_id uuid not null, access_token_ciphertext text not null);
create table public.instagram_oauth_states(state text primary key, user_id uuid not null);
alter table public.artist_leads enable row level security;
alter table public.availability_exceptions enable row level security;
alter table public.instagram_connections enable row level security;
alter table public.instagram_oauth_states enable row level security;
grant select, insert, update, delete on public.artist_leads, public.availability_exceptions, public.instagram_connections, public.instagram_oauth_states to anon, authenticated, service_role;
