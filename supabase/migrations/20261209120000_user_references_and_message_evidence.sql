-- Permanent pseudonymous user references and protected message-report evidence.
-- Additive only. Do not apply to production until disposable-DB integration tests pass.

create schema if not exists private;

create sequence if not exists private.artspace_user_ref_seq
  as bigint start with 1 increment by 1;

create table if not exists private.user_reference_map (
  user_id uuid primary key,
  reference_code text not null unique,
  created_at timestamptz not null default now()
);

-- Preserve existing private-schema function access used by messaging RLS policies.
-- Grant the worker role schema usage, but restrict only the new tables/sequences.
grant usage on schema private to service_role;
revoke all on private.user_reference_map from public, anon, authenticated;
grant all on private.user_reference_map to service_role;
revoke all on sequence private.artspace_user_ref_seq from public, anon, authenticated;
grant usage, select on sequence private.artspace_user_ref_seq to service_role;

create or replace function private.assign_artspace_user_reference()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
begin
  insert into private.user_reference_map(user_id, reference_code)
  values (
    new.id,
    'TART-' || lpad(nextval('private.artspace_user_ref_seq')::text, 10, '0')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function private.assign_artspace_user_reference() from public, anon, authenticated;

-- Backfill existing accounts in a stable order before enabling the signup trigger.
insert into private.user_reference_map(user_id, reference_code)
select u.id, 'TART-' || lpad(nextval('private.artspace_user_ref_seq')::text, 10, '0')
from auth.users u
left join private.user_reference_map m on m.user_id = u.id
where m.user_id is null
order by u.created_at, u.id;

drop trigger if exists trg_assign_artspace_user_reference on auth.users;
create trigger trg_assign_artspace_user_reference
after insert on auth.users
for each row execute function private.assign_artspace_user_reference();

-- Keep durable reference codes on money-bearing records even after auth identities are removed.
alter table public.bookings
  add column if not exists customer_reference_code text,
  add column if not exists artist_reference_code text;
alter table public.payments
  add column if not exists customer_reference_code text,
  add column if not exists artist_reference_code text;

update public.bookings b
set customer_reference_code = m.reference_code
from private.user_reference_map m
where b.customer_id = m.user_id and b.customer_reference_code is null;

update public.bookings b
set artist_reference_code = m.reference_code
from public.artists a
join private.user_reference_map m on m.user_id = a.user_id
where b.artist_id = a.id and b.artist_reference_code is null;

update public.payments p
set customer_reference_code = m.reference_code
from private.user_reference_map m
where p.customer_id = m.user_id and p.customer_reference_code is null;

update public.payments p
set artist_reference_code = m.reference_code
from public.artists a
join private.user_reference_map m on m.user_id = a.user_id
where p.artist_id = a.id and p.artist_reference_code is null;

create or replace function private.stamp_financial_user_references()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  if new.customer_id is not null then
    select reference_code into new.customer_reference_code
    from private.user_reference_map where user_id = new.customer_id;
  end if;
  if tg_table_name = 'bookings' then
    select m.reference_code into new.artist_reference_code
    from public.artists a
    join private.user_reference_map m on m.user_id = a.user_id
    where a.id = new.artist_id;
  elsif tg_table_name = 'payments' and new.artist_id is not null then
    select m.reference_code into new.artist_reference_code
    from public.artists a
    join private.user_reference_map m on m.user_id = a.user_id
    where a.id = new.artist_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bookings_stamp_user_references on public.bookings;
create trigger trg_bookings_stamp_user_references
before insert or update of customer_id, artist_id on public.bookings
for each row execute function private.stamp_financial_user_references();

drop trigger if exists trg_payments_stamp_user_references on public.payments;
create trigger trg_payments_stamp_user_references
before insert or update of customer_id, artist_id on public.payments
for each row execute function private.stamp_financial_user_references();

-- Reports must survive deletion of the reporting auth account.
alter table public.content_reports alter column reporter_id drop not null;

create table if not exists private.message_report_evidence (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null unique references public.content_reports(id) on delete restrict,
  conversation_id uuid not null,
  reported_message_id uuid not null,
  reporter_reference_code text,
  sender_reference_code text,
  evidence_snapshot jsonb not null,
  evidence_sha256 text not null,
  captured_at timestamptz not null default now(),
  retention_hold boolean not null default true,
  retention_until timestamptz,
  case_closed_at timestamptz
);

create index if not exists idx_message_report_evidence_conversation
  on private.message_report_evidence(conversation_id);
create index if not exists idx_message_report_evidence_retention
  on private.message_report_evidence(retention_hold, retention_until);

revoke all on private.message_report_evidence from public, anon, authenticated;
grant all on private.message_report_evidence to service_role;

create or replace function private.capture_reported_message_evidence()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_message public.messages%rowtype;
  v_conversation_id uuid;
  v_reporter_ref text;
  v_sender_ref text;
  v_snapshot jsonb;
  v_hash text;
begin
  if new.content_type <> 'message' then
    return new;
  end if;

  select m.* into v_message
  from public.messages m
  where m.id = new.content_id;

  if not found then
    raise exception 'Reported message not found' using errcode = '23503';
  end if;

  if v_message.sender_id = new.reporter_id then
    raise exception 'You cannot report your own message' using errcode = '42501';
  end if;

  v_conversation_id := v_message.conversation_id;

  if not exists (
    select 1
    from public.conversations c
    left join public.artists a on a.id = c.artist_id
    where c.id = v_conversation_id
      and (
        c.customer_id = new.reporter_id
        or a.user_id = new.reporter_id
      )
  ) then
    raise exception 'Only conversation participants may report a message' using errcode = '42501';
  end if;

  select reference_code into v_reporter_ref
  from private.user_reference_map where user_id = new.reporter_id;

  select reference_code into v_sender_ref
  from private.user_reference_map where user_id = v_message.sender_id;

  -- Preserve the complete conversation, not only the reported message,
  -- so moderation can understand context after either participant deletes an account.
  select coalesce(jsonb_agg(to_jsonb(ctx) order by ctx.created_at, ctx.id), '[]'::jsonb)
  into v_snapshot
  from (
    select m.id, m.conversation_id, m.sender_id,
           sender_ref.reference_code as sender_reference_code,
           m.body, m.attachments, m.created_at
    from public.messages m
    left join private.user_reference_map sender_ref on sender_ref.user_id = m.sender_id
    where m.conversation_id = v_conversation_id
  ) ctx;

  v_hash := encode(extensions.digest(convert_to(v_snapshot::text, 'UTF8'), 'sha256'), 'hex');

  insert into private.message_report_evidence(
    report_id, conversation_id, reported_message_id,
    reporter_reference_code, sender_reference_code,
    evidence_snapshot, evidence_sha256
  ) values (
    new.id, v_conversation_id, v_message.id,
    v_reporter_ref, v_sender_ref, v_snapshot, v_hash
  );

  return new;
end;
$$;

revoke all on function private.capture_reported_message_evidence() from public, anon, authenticated;

drop trigger if exists trg_capture_reported_message_evidence on public.content_reports;
create trigger trg_capture_reported_message_evidence
after insert on public.content_reports
for each row execute function private.capture_reported_message_evidence();

-- Preserve complete conversations when at least one message has been reported.
-- Unreported conversations continue through the existing account-deletion cleanup.
create or replace function public.prepare_account_deletion(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_artist_id uuid;
  v_is_admin boolean;
  v_admin_count integer;
  v_preserved_conversations integer := 0;
begin
  if p_user_id is null then
    raise exception 'Account identifier is required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'Account profile not found' using errcode = 'P0002';
  end if;

  perform 1 from public.profiles p where p.id = p_user_id for update;

  select exists (select 1 from public.user_roles ur where ur.user_id = p_user_id and ur.role = 'admin')
  into v_is_admin;
  if v_is_admin then
    select count(*) into v_admin_count from public.user_roles ur where ur.role = 'admin';
    if v_admin_count <= 1 then
      raise exception 'LAST_ADMIN_ACCOUNT: transfer admin access before deleting this account' using errcode = '23514';
    end if;
  end if;

  select a.id into v_artist_id from public.artists a where a.user_id = p_user_id for update;

  if exists (select 1 from public.bookings b where b.customer_id = p_user_id
    and b.status in ('pending', 'held', 'awaiting_payment', 'confirmed')) then
    raise exception 'OPEN_CUSTOMER_BOOKINGS: cancel or complete active bookings before deleting this account' using errcode = '23514';
  end if;
  if v_artist_id is not null and exists (select 1 from public.bookings b where b.artist_id = v_artist_id
    and b.status in ('pending', 'held', 'awaiting_payment', 'confirmed')) then
    raise exception 'OPEN_ARTIST_BOOKINGS: settle or cancel active client bookings before deleting this account' using errcode = '23514';
  end if;

  select count(*) into v_preserved_conversations
  from public.conversations c
  where (c.customer_id = p_user_id or (v_artist_id is not null and c.artist_id = v_artist_id))
    and exists (select 1 from private.message_report_evidence e where e.conversation_id = c.id and e.retention_hold);

  update public.profiles
  set deletion_pending_at = coalesce(deletion_pending_at, now()),
      display_name = 'Deleted account', avatar_url = null, city = null, country = null,
      chat_count = 0, updated_at = now()
  where id = p_user_id;

  delete from public.messages m using public.conversations c
  where m.conversation_id = c.id
    and (c.customer_id = p_user_id or (v_artist_id is not null and c.artist_id = v_artist_id))
    and not exists (select 1 from private.message_report_evidence e where e.conversation_id = c.id and e.retention_hold);

  delete from public.conversations c
  where (c.customer_id = p_user_id or (v_artist_id is not null and c.artist_id = v_artist_id))
    and not exists (select 1 from private.message_report_evidence e where e.conversation_id = c.id and e.retention_hold);

  update public.bookings set customer_id = null, design_request_id = null where customer_id = p_user_id;
  update public.payments set customer_id = null where customer_id = p_user_id;
  delete from public.design_requests where customer_id = p_user_id;
  delete from public.saved_designs where user_id = p_user_id;
  delete from public.reviews where customer_id = p_user_id;
  delete from public.user_blocks where blocker_id = p_user_id or blocked_id = p_user_id;
  delete from public.push_subscriptions where user_id = p_user_id;
  update public.messages set sender_id = null where sender_id = p_user_id
    and not exists (select 1 from private.message_report_evidence e where e.conversation_id = messages.conversation_id and e.retention_hold);
  update public.admin_audit_log set admin_id = null where admin_id = p_user_id;
  update public.content_reports set reporter_id = null where reporter_id = p_user_id;
  delete from public.user_roles where user_id = p_user_id;

  if v_artist_id is not null then
    delete from public.artist_certifications where artist_id = v_artist_id;
    delete from public.portfolio_items where artist_id = v_artist_id;
    delete from public.reels where artist_id = v_artist_id;
    delete from public.saved_designs
      where design_id in (select d.id from public.designs d where d.artist_id = v_artist_id);
    update public.design_requests set design_id = null, reel_url = null where artist_id = v_artist_id;
    delete from public.designs where artist_id = v_artist_id;
    delete from public.artist_availability where artist_id = v_artist_id;
    delete from public.availability_exceptions where artist_id = v_artist_id;
    update public.featured_artists set active = false where artist_id = v_artist_id;
    update public.artists
    set user_id = null, slug = 'deleted-' || id::text, name = 'Deleted artist',
        bio = null, styles = '{}'::text[], studio_name = null, city = null, country = null,
        specialty = null, status = 'suspended', verified_at = null, hourly_rate = 1500,
        experience_years = 0, avatar_url = null, available = false, rejection_reason = null
    where id = v_artist_id;
  end if;

  return jsonb_build_object(
    'success', true,
    'artist_id', v_artist_id,
    'deletion_pending', true,
    'preserved_reported_conversations', v_preserved_conversations
  );
end;
$$;

revoke all on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;


-- Moderators may view preserved evidence only through an audited, role-checked RPC.
create or replace function public.admin_get_message_report_evidence(p_report_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_evidence private.message_report_evidence%rowtype;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  select * into v_evidence
  from private.message_report_evidence
  where report_id = p_report_id;

  if not found then
    raise exception 'Message report evidence not found' using errcode = 'P0002';
  end if;

  insert into public.admin_audit_log(admin_id, action, target_type, target_id, reason, metadata)
  values (
    auth.uid(),
    'view_message_report_evidence',
    'content_report',
    p_report_id,
    'Moderator evidence review',
    jsonb_build_object('evidence_id', v_evidence.id, 'evidence_sha256', v_evidence.evidence_sha256)
  );

  return jsonb_build_object(
    'report_id', v_evidence.report_id,
    'conversation_id', v_evidence.conversation_id,
    'reported_message_id', v_evidence.reported_message_id,
    'reporter_reference_code', v_evidence.reporter_reference_code,
    'sender_reference_code', v_evidence.sender_reference_code,
    'evidence_snapshot', v_evidence.evidence_snapshot,
    'evidence_sha256', v_evidence.evidence_sha256,
    'captured_at', v_evidence.captured_at,
    'retention_hold', v_evidence.retention_hold,
    'retention_until', v_evidence.retention_until
  );
end;
$$;

revoke all on function public.admin_get_message_report_evidence(uuid) from public, anon;
grant execute on function public.admin_get_message_report_evidence(uuid) to authenticated;
