-- Booking response window and refund outbox.
-- Prepared on the repair branch only. Do not apply to production until reviewed.
begin;

alter table public.bookings
  add column if not exists artist_response_deadline_at timestamptz,
  add column if not exists artist_responded_at timestamptz,
  add column if not exists cancellation_reason text;

-- Enforce the product's fixed one-hour appointment duration in the database.
-- A trigger (rather than a validated CHECK constraint) preserves historical
-- bookings while preventing new or rescheduled bookings from bypassing it.
create or replace function public.enforce_one_hour_booking_duration()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $duration$
begin
  if new.ends_at is distinct from new.starts_at + interval '1 hour' then
    raise exception 'Appointments must be exactly one hour'
      using errcode = '22023';
  end if;
  return new;
end;
$duration$;
revoke all on function public.enforce_one_hour_booking_duration() from public, anon, authenticated;
drop trigger if exists trg_enforce_one_hour_booking_duration on public.bookings;
create trigger trg_enforce_one_hour_booking_duration
before insert or update of starts_at, ends_at on public.bookings
for each row execute function public.enforce_one_hour_booking_duration();

alter table public.bookings
  drop constraint if exists bookings_cancellation_reason_check;
alter table public.bookings
  add constraint bookings_cancellation_reason_check
  check (cancellation_reason is null or cancellation_reason in
    ('artist_declined', 'artist_timeout', 'customer_cancelled', 'admin_cancelled'));

-- Give already-paid requests a fresh response window when this migration is eventually deployed.
update public.bookings
set artist_response_deadline_at = now() + interval '30 minutes'
where status = 'pending'
  and cover_charge_paid is true
  and artist_response_deadline_at is null;

create index if not exists bookings_pending_response_deadline_idx
  on public.bookings (artist_response_deadline_at)
  where status = 'pending' and cover_charge_paid is true;

create table if not exists public.booking_refund_requests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  payment_id uuid not null unique references public.payments(id) on delete restrict,
  provider text not null check (provider = 'razorpay'),
  provider_payment_id text not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency = 'INR'),
  idempotency_key text not null unique,
  provider_refund_id text unique,
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'submitted', 'processed', 'manual_review')),
  attempts integer not null default 0 check (attempts >= 0),
  retry_after timestamptz not null default now(),
  lease_expires_at timestamptz,
  last_error text,
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists booking_refund_requests_queue_idx
  on public.booking_refund_requests (retry_after, requested_at)
  where status in ('queued', 'processing');
create index if not exists booking_refund_requests_submitted_idx
  on public.booking_refund_requests (updated_at)
  where status = 'submitted';

alter table public.booking_refund_requests enable row level security;
revoke all on public.booking_refund_requests from public, anon, authenticated;
grant all on public.booking_refund_requests to service_role;

create or replace function public.set_booking_artist_response_deadline()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.status = 'pending' and new.cover_charge_paid is true
     and (tg_op = 'INSERT' or old.status is distinct from 'pending'
          or old.cover_charge_paid is distinct from true)
     and new.artist_response_deadline_at is null then
    new.artist_response_deadline_at := now() + interval '30 minutes';
  end if;
  return new;
end;
$$;
revoke all on function public.set_booking_artist_response_deadline() from public, anon, authenticated;

drop trigger if exists trg_booking_artist_response_deadline on public.bookings;
create trigger trg_booking_artist_response_deadline
before insert or update of status, cover_charge_paid on public.bookings
for each row execute function public.set_booking_artist_response_deadline();

create or replace function public.artist_confirm_booking(p_booking_id uuid)
returns table(booking_id uuid, booking_status text)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_booking public.bookings%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found' using errcode = 'P0002'; end if;
  if not exists (
    select 1 from public.artists a
    where a.id = v_booking.artist_id and a.user_id = v_user_id and a.status = 'active'
  ) then
    raise exception 'Only the owning active artist can confirm this booking' using errcode = '42501';
  end if;
  if v_booking.status <> 'pending' or v_booking.cover_charge_paid is not true then
    raise exception 'Booking is not ready for artist confirmation' using errcode = 'P0001';
  end if;
  if v_booking.artist_response_deadline_at is null
     or v_booking.artist_response_deadline_at <= now() then
    raise exception 'Artist response window has expired' using errcode = 'P0001';
  end if;
  update public.bookings
  set status = 'confirmed', artist_responded_at = now()
  where id = p_booking_id and status = 'pending'
    and artist_response_deadline_at > now();
  if not found then raise exception 'Booking state changed; refresh and retry' using errcode = '40001'; end if;
  return query select p_booking_id, 'confirmed'::text;
end;
$$;
revoke all on function public.artist_confirm_booking(uuid) from public, anon;
grant execute on function public.artist_confirm_booking(uuid) to authenticated;

create or replace function public.artist_decline_booking(p_booking_id uuid)
returns table(booking_id uuid, booking_status text, cancellation_reason text)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_payment public.payments%rowtype;
  v_reason text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found' using errcode = 'P0002'; end if;
  if not exists (
    select 1 from public.artists a
    where a.id = v_booking.artist_id and a.user_id = v_user_id and a.status = 'active'
  ) then
    raise exception 'Only the owning active artist can decline this booking' using errcode = '42501';
  end if;
  if v_booking.status <> 'pending' or v_booking.cover_charge_paid is not true then
    raise exception 'Booking is not awaiting an artist response' using errcode = 'P0001';
  end if;
  v_reason := case when v_booking.artist_response_deadline_at <= now()
    then 'artist_timeout' else 'artist_declined' end;
  select * into v_payment from public.payments p
  where p.booking_id = p_booking_id and p.payment_type = 'cover_charge'
    and p.status = 'captured' and p.provider = 'razorpay'
    and p.provider_payment_id is not null
  order by p.created_at desc limit 1 for update;
  if not found then
    raise exception 'Captured cover-charge payment record is missing; cancellation blocked for reconciliation'
      using errcode = 'P0001';
  end if;
  update public.bookings
  set status = 'cancelled', cancellation_reason = v_reason, artist_responded_at = now()
  where id = p_booking_id and status = 'pending';
  if not found then raise exception 'Booking state changed; retry' using errcode = '40001'; end if;
  insert into public.booking_refund_requests
    (booking_id, payment_id, provider, provider_payment_id, amount_minor, currency, idempotency_key)
  values
    (p_booking_id, v_payment.id, 'razorpay', v_payment.provider_payment_id,
     v_payment.amount_minor, v_payment.currency, replace(gen_random_uuid()::text, '-', ''))
  on conflict (payment_id) do nothing;
  return query select p_booking_id, 'cancelled'::text, v_reason;
end;
$$;
revoke all on function public.artist_decline_booking(uuid) from public, anon;
grant execute on function public.artist_decline_booking(uuid) to authenticated;

create or replace function public.expire_unanswered_bookings(p_limit integer default 100)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_booking public.bookings%rowtype;
  v_payment public.payments%rowtype;
  v_count integer := 0;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  for v_booking in
    select * from public.bookings
    where status = 'pending' and cover_charge_paid is true
      and artist_response_deadline_at <= now()
    order by artist_response_deadline_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 100), 500))
  loop
    select * into v_payment from public.payments p
    where p.booking_id = v_booking.id and p.payment_type = 'cover_charge'
      and p.status = 'captured' and p.provider = 'razorpay'
      and p.provider_payment_id is not null
    order by p.created_at desc limit 1 for update;
    if not found then
      -- Fail closed for this booking, but do not let one inconsistent row
      -- roll back every other eligible timeout in this batch.
      raise warning 'Captured cover-charge payment missing for expired booking %; left pending for reconciliation', v_booking.id;
      continue;
    end if;
    update public.bookings
    set status = 'cancelled', cancellation_reason = 'artist_timeout'
    where id = v_booking.id and status = 'pending';
    if found then
      insert into public.booking_refund_requests
        (booking_id, payment_id, provider, provider_payment_id, amount_minor, currency, idempotency_key)
      values
        (v_booking.id, v_payment.id, 'razorpay', v_payment.provider_payment_id,
         v_payment.amount_minor, v_payment.currency, replace(gen_random_uuid()::text, '-', ''))
      on conflict (payment_id) do nothing;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.expire_unanswered_bookings(integer) from public, anon, authenticated;
grant execute on function public.expire_unanswered_bookings(integer) to service_role;

create or replace function public.claim_booking_refund()
returns table(
  refund_request_id uuid, payment_id uuid, provider_payment_id text,
  amount_minor bigint, currency text, idempotency_key text, provider_refund_id text, status text, attempts integer
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  update public.booking_refund_requests r
  set status = 'manual_review', last_error = coalesce(r.last_error, 'Retry limit exceeded'),
      lease_expires_at = null, updated_at = now()
  where r.status = 'processing' and r.attempts >= 12 and r.lease_expires_at <= now();
  return query
  with candidate as (
    select r.id from public.booking_refund_requests r
    where (r.status = 'queued' and r.retry_after <= now())
       or (r.status = 'processing' and r.lease_expires_at <= now())
    order by r.requested_at
    for update skip locked
    limit 1
  ), claimed as (
    update public.booking_refund_requests r
    set status = 'processing', attempts = r.attempts + 1,
        lease_expires_at = now() + interval '3 minutes', updated_at = now()
    from candidate c where r.id = c.id
    returning r.*
  )
  select c.id, c.payment_id, c.provider_payment_id, c.amount_minor, c.currency,
         c.idempotency_key, c.provider_refund_id, c.status, c.attempts
  from claimed c;
end;
$$;
revoke all on function public.claim_booking_refund() from public, anon, authenticated;
grant execute on function public.claim_booking_refund() to service_role;

create or replace function public.record_booking_refund_result(
  p_refund_request_id uuid,
  p_status text,
  p_provider_refund_id text default null,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_status not in ('queued', 'submitted', 'processed', 'manual_review') then
    raise exception 'Invalid refund status' using errcode = '22023';
  end if;
  update public.booking_refund_requests
  set status = p_status,
      provider_refund_id = coalesce(p_provider_refund_id, provider_refund_id),
      last_error = left(p_error, 1000),
      retry_after = case when p_status = 'queued' then now() + interval '2 minutes' else retry_after end,
      lease_expires_at = null,
      updated_at = now(),
      processed_at = case when p_status = 'processed' then now() else processed_at end
  where id = p_refund_request_id;
  if not found then raise exception 'Refund request not found' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.record_booking_refund_result(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.record_booking_refund_result(uuid, text, text, text) to service_role;

commit;
