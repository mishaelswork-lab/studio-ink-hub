do $roles$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end
$roles$;
create extension if not exists pgcrypto;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create type public.app_role as enum ('customer','artist','admin');
create table public.user_roles(user_id uuid not null, role public.app_role not null, primary key(user_id,role));
create table public.artists(id uuid primary key, user_id uuid unique, status text not null default 'pending',
  available boolean not null default false, rejection_reason text, verified_at timestamptz);
create table public.portfolio_items(id uuid primary key, artist_id uuid not null references public.artists(id), approved boolean not null default false);
create table public.reels(id uuid primary key, artist_id uuid not null references public.artists(id),
  moderation_status text not null default 'pending', moderation_reason text, updated_at timestamptz default now());
create table public.admin_audit_log(id uuid primary key default gen_random_uuid(), admin_id uuid not null,
  action text not null,target_type text not null,target_id uuid,reason text,metadata jsonb default '{}'::jsonb);
create table public.user_blocks(id uuid primary key default gen_random_uuid(),blocker_id uuid not null,
  blocked_id uuid not null,unique(blocker_id,blocked_id));
create or replace function public.has_role(p_user_id uuid,p_role public.app_role)
returns boolean language sql stable security definer set search_path=pg_catalog,public,auth as $$
  select p_user_id=auth.uid() and exists(select 1 from public.user_roles ur where ur.user_id=p_user_id and ur.role=p_role)
$$;
create or replace function public.admin_review_artist(p_artist_id uuid,p_decision text,p_reason text default null)
returns public.artists language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_admin uuid:=auth.uid(); v_artist public.artists%rowtype; v_photo_count integer;
begin
 if v_admin is null or not exists(select 1 from public.user_roles ur where ur.user_id=v_admin and ur.role='admin') then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_decision not in ('approve','reject') then raise exception 'Invalid review decision' using errcode='22023'; end if;
 select * into v_artist from public.artists where id=p_artist_id for update;
 if not found then raise exception 'Artist not found' using errcode='P0002'; end if;
 if v_artist.user_id=v_admin then raise exception 'Administrators cannot review their own artist application' using errcode='42501'; end if;
 if v_artist.status not in ('pending','suspended') then raise exception 'Artist application is not awaiting review' using errcode='P0001'; end if;
 select count(*) into v_photo_count from public.portfolio_items where artist_id=p_artist_id;
 if p_decision='approve' then
  if v_photo_count<2 then raise exception 'At least two portfolio items are required' using errcode='22023'; end if;
  update public.portfolio_items set approved=true where artist_id=p_artist_id;
  update public.artists set status='active',rejection_reason=null,available=false,verified_at=now() where id=p_artist_id returning * into v_artist;
 else
  if length(trim(coalesce(p_reason,'')))<3 then raise exception 'A rejection reason is required' using errcode='22023'; end if;
  update public.artists set status='suspended',rejection_reason=trim(p_reason),available=false where id=p_artist_id returning * into v_artist;
 end if;
 insert into public.admin_audit_log(admin_id,action,target_type,target_id,reason,metadata)
 values(v_admin,'artist_application_'||p_decision,'artist',p_artist_id,case when p_decision='reject' then trim(p_reason) else null end,jsonb_build_object('portfolio_item_count',v_photo_count));
 return v_artist;
end $$;
create or replace function public.admin_review_reel(p_reel_id uuid,p_decision text,p_reason text default null)
returns table(reel_id uuid,moderation_status text) language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_admin uuid:=auth.uid(); v_reel public.reels%rowtype;
begin
 if v_admin is null or not public.has_role(v_admin,'admin') then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_decision not in ('approve','reject') then raise exception 'Invalid moderation decision' using errcode='22023'; end if;
 select * into v_reel from public.reels where id=p_reel_id for update;
 if not found then raise exception 'Reel not found' using errcode='P0002'; end if;
 if exists(select 1 from public.artists a where a.id=v_reel.artist_id and a.user_id=v_admin) then raise exception 'Administrators cannot moderate their own reels' using errcode='42501'; end if;
 if v_reel.moderation_status not in ('pending','flagged') then raise exception 'Reel is not awaiting moderation' using errcode='P0001'; end if;
 if p_decision='reject' and length(trim(coalesce(p_reason,'')))<3 then raise exception 'A rejection reason is required' using errcode='22023'; end if;
 update public.reels set moderation_status=case when p_decision='approve' then 'approved' else 'rejected' end,
  moderation_reason=case when p_decision='approve' then null else trim(p_reason) end,updated_at=now() where id=p_reel_id;
 insert into public.admin_audit_log(admin_id,action,target_type,target_id,reason,metadata)
 values(v_admin,'reel_'||case when p_decision='approve' then 'approved' else 'rejected' end,'reel',p_reel_id,
 nullif(trim(p_reason),''),jsonb_build_object('previous_status',v_reel.moderation_status));
 return query select p_reel_id,case when p_decision='approve' then 'approved'::text else 'rejected'::text end;
end $$;
create or replace function public.admin_write_audit(p_action text,p_target_type text,p_target_id uuid,p_reason text default null,p_metadata jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_admin uuid:=auth.uid(); v_id uuid;
begin
 if v_admin is null or not public.has_role(v_admin,'admin') then raise exception 'Admin access required' using errcode='42501'; end if;
 if length(trim(coalesce(p_action,''))) not between 3 and 80 or length(trim(coalesce(p_target_type,''))) not between 2 and 40 then raise exception 'Invalid audit event' using errcode='22023'; end if;
 insert into public.admin_audit_log(admin_id,action,target_type,target_id,reason,metadata)
 values(v_admin,trim(p_action),trim(p_target_type),p_target_id,nullif(trim(p_reason),''),coalesce(p_metadata,'{}'::jsonb)) returning id into v_id;
 return v_id;
end $$;
create or replace function public.toggle_artist_block(p_artist_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_user_id uuid:=auth.uid(); v_artist_user_id uuid; v_existing_id uuid;
begin
 if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select a.user_id into v_artist_user_id from public.artists a where a.id=p_artist_id for update;
 if not found or v_artist_user_id is null then raise exception 'Artist not found' using errcode='P0002'; end if;
 if v_artist_user_id=v_user_id then raise exception 'You cannot block your own artist profile' using errcode='42501'; end if;
 select ub.id into v_existing_id from public.user_blocks ub where ub.blocker_id=v_user_id and ub.blocked_id=v_artist_user_id;
 if found then delete from public.user_blocks where id=v_existing_id; return false; end if;
 insert into public.user_blocks(blocker_id,blocked_id) values(v_user_id,v_artist_user_id) on conflict do nothing;
 return true;
end $$;
create or replace function public.artist_confirm_booking(uuid) returns void language plpgsql as $stub$ begin return; end $stub$;
create or replace function public.artist_replace_weekly_availability(jsonb) returns void language plpgsql as $stub$ begin return; end $stub$;
create or replace function public.artist_resubmit_application() returns void language plpgsql as $stub$ begin return; end $stub$;
create or replace function public.artist_set_availability(boolean) returns void language plpgsql as $stub$ begin return; end $stub$;
create or replace function public.artist_update_own_profile(text,text,text,text,integer,integer,text) returns void language plpgsql as $stub$ begin return; end $stub$;
create or replace function public.create_booking_hold(uuid,timestamptz,timestamptz,text,text,text,text,text) returns void language plpgsql as $stub$ begin return; end $stub$;
create or replace function public.get_my_artist_profile() returns void language plpgsql as $stub$ begin return; end $stub$;
create or replace function public.is_artist_blocked(uuid) returns void language plpgsql as $stub$ begin return; end $stub$;

grant usage on schema public,auth to anon,authenticated,service_role;
grant execute on function auth.uid() to anon,authenticated,service_role;
grant execute on all functions in schema public to authenticated,service_role;
grant select,insert,update,delete on all tables in schema public to authenticated,service_role;
