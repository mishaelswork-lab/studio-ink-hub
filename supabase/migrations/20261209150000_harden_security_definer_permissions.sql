-- Harden the 13 client-callable SECURITY DEFINER functions.
-- Keep authenticated execution for app/RLS use, but explicitly deny PUBLIC/anon.
-- Every function continues to enforce its own identity/role checks.
revoke all on function public.admin_review_artist(uuid,text,text) from public, anon;
revoke all on function public.admin_review_reel(uuid,text,text) from public, anon;
revoke all on function public.admin_write_audit(text,text,uuid,text,jsonb) from public, anon;
revoke all on function public.artist_confirm_booking(uuid) from public, anon;
revoke all on function public.artist_replace_weekly_availability(jsonb) from public, anon;
revoke all on function public.artist_resubmit_application() from public, anon;
revoke all on function public.artist_set_availability(boolean) from public, anon;
revoke all on function public.artist_update_own_profile(text,text,text,text,integer,integer,text) from public, anon;
revoke all on function public.create_booking_hold(uuid,timestamptz,timestamptz,text,text,text,text,text) from public, anon;
revoke all on function public.get_my_artist_profile() from public, anon;
revoke all on function public.has_role(uuid,public.app_role) from public, anon;
revoke all on function public.is_artist_blocked(uuid) from public, anon;
revoke all on function public.toggle_artist_block(uuid) from public, anon;

grant execute on function public.admin_review_artist(uuid,text,text) to authenticated, service_role;
grant execute on function public.admin_review_reel(uuid,text,text) to authenticated, service_role;
grant execute on function public.admin_write_audit(text,text,uuid,text,jsonb) to authenticated, service_role;
grant execute on function public.artist_confirm_booking(uuid) to authenticated, service_role;
grant execute on function public.artist_replace_weekly_availability(jsonb) to authenticated, service_role;
grant execute on function public.artist_resubmit_application() to authenticated, service_role;
grant execute on function public.artist_set_availability(boolean) to authenticated, service_role;
grant execute on function public.artist_update_own_profile(text,text,text,text,integer,integer,text) to authenticated, service_role;
grant execute on function public.create_booking_hold(uuid,timestamptz,timestamptz,text,text,text,text,text) to authenticated, service_role;
grant execute on function public.get_my_artist_profile() to authenticated, service_role;
grant execute on function public.has_role(uuid,public.app_role) to authenticated, service_role;
grant execute on function public.is_artist_blocked(uuid) to authenticated, service_role;
grant execute on function public.toggle_artist_block(uuid) to authenticated, service_role;

-- An administrator must not review their own artist application.
create or replace function public.admin_review_artist(
  p_artist_id uuid,
  p_decision text,
  p_reason text default null
)
returns public.artists
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_admin uuid := auth.uid();
  v_artist public.artists%rowtype;
  v_photo_count integer;
begin
  if v_admin is null or not exists (
    select 1 from public.user_roles ur
    where ur.user_id = v_admin and ur.role = 'admin'
  ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_decision not in ('approve','reject') then
    raise exception 'Invalid review decision' using errcode = '22023';
  end if;
  select * into v_artist from public.artists where id = p_artist_id for update;
  if not found then raise exception 'Artist not found' using errcode = 'P0002'; end if;
  if v_artist.user_id = v_admin then
    raise exception 'Administrators cannot review their own artist application' using errcode = '42501';
  end if;
  if v_artist.status not in ('pending','suspended') then
    raise exception 'Artist application is not awaiting review' using errcode = 'P0001';
  end if;
  select count(*) into v_photo_count
  from public.portfolio_items where artist_id = p_artist_id;
  if p_decision = 'approve' then
    if v_photo_count < 2 then
      raise exception 'At least two portfolio items are required' using errcode = '22023';
    end if;
    update public.portfolio_items set approved = true where artist_id = p_artist_id;
    update public.artists
      set status='active', rejection_reason=null, available=false, verified_at=now()
      where id=p_artist_id returning * into v_artist;
  else
    if length(trim(coalesce(p_reason,''))) < 3 then
      raise exception 'A rejection reason is required' using errcode = '22023';
    end if;
    update public.artists
      set status='suspended', rejection_reason=trim(p_reason), available=false
      where id=p_artist_id returning * into v_artist;
  end if;
  insert into public.admin_audit_log(admin_id,action,target_type,target_id,reason,metadata)
  values(v_admin,'artist_application_'||p_decision,'artist',p_artist_id,
    case when p_decision='reject' then trim(p_reason) else null end,
    jsonb_build_object('portfolio_item_count',v_photo_count));
  return v_artist;
end;
$function$;

-- An administrator must not moderate a reel belonging to their own artist account.
create or replace function public.admin_review_reel(
  p_reel_id uuid,
  p_decision text,
  p_reason text default null
)
returns table(reel_id uuid, moderation_status text)
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_admin uuid := auth.uid();
  v_reel public.reels%rowtype;
begin
  if v_admin is null or not public.has_role(v_admin,'admin') then
    raise exception 'Admin access required' using errcode='42501';
  end if;
  if p_decision not in ('approve','reject') then
    raise exception 'Invalid moderation decision' using errcode='22023';
  end if;
  select * into v_reel from public.reels where id=p_reel_id for update;
  if not found then raise exception 'Reel not found' using errcode='P0002'; end if;
  if exists (
    select 1 from public.artists a
    where a.id=v_reel.artist_id and a.user_id=v_admin
  ) then
    raise exception 'Administrators cannot moderate their own reels' using errcode='42501';
  end if;
  if v_reel.moderation_status not in ('pending','flagged') then
    raise exception 'Reel is not awaiting moderation' using errcode='P0001';
  end if;
  if p_decision='reject' and length(trim(coalesce(p_reason,'')))<3 then
    raise exception 'A rejection reason is required' using errcode='22023';
  end if;
  update public.reels
  set moderation_status=case when p_decision='approve' then 'approved' else 'rejected' end,
      moderation_reason=case when p_decision='approve' then null else trim(p_reason) end,
      updated_at=now()
  where id=p_reel_id;
  insert into public.admin_audit_log(admin_id,action,target_type,target_id,reason,metadata)
  values(v_admin,'reel_'||case when p_decision='approve' then 'approved' else 'rejected' end,
    'reel',p_reel_id,nullif(trim(p_reason),''),jsonb_build_object('previous_status',v_reel.moderation_status));
  return query select p_reel_id,
    case when p_decision='approve' then 'approved'::text else 'rejected'::text end;
end;
$function$;

revoke all on function public.admin_review_artist(uuid,text,text) from public, anon;
revoke all on function public.admin_review_reel(uuid,text,text) from public, anon;
grant execute on function public.admin_review_artist(uuid,text,text) to authenticated, service_role;
grant execute on function public.admin_review_reel(uuid,text,text) to authenticated, service_role;
