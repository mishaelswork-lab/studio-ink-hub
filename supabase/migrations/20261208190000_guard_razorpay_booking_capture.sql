-- Prevent captured cover-charge payments from converting expired or overlapping holds.
-- Serializes against create_booking_hold(), which also locks the artist row.
create or replace function public.finalize_razorpay_payment(
  p_payment_id uuid,
  p_provider_payment_id text,
  p_provider_signature text
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_payment public.payments%rowtype;
  v_booking public.bookings%rowtype;
  v_artist_id uuid;
  v_days integer;
  v_days_text text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;

  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;

  if not found then raise exception 'payment not found'; end if;

  if v_payment.status = 'captured' then
    if v_payment.provider_payment_id = p_provider_payment_id then
      return jsonb_build_object('success', true, 'already_processed', true);
    end if;
    raise exception 'payment already finalized';
  end if;

  if coalesce(v_payment.status, '') not in ('created', 'pending') then
    raise exception 'payment is not payable';
  end if;

  if v_payment.provider is distinct from 'razorpay'
     or v_payment.provider_order_id is null
     or p_provider_payment_id is null
     or length(p_provider_payment_id) = 0
     or p_provider_signature is null
     or length(p_provider_signature) = 0
     or v_payment.customer_id is null
     or v_payment.amount_minor <= 0
     or v_payment.currency is distinct from 'INR' then
    raise exception 'invalid payment attribution';
  end if;

  if v_payment.payment_type = 'cover_charge' then
    if v_payment.booking_id is null or v_payment.artist_id is null then
      raise exception 'booking attribution missing';
    end if;

    -- Read the artist id, then take the same per-artist row lock used by
    -- create_booking_hold() before validating the slot. This serializes both
    -- hold creation and payment capture for a given artist.
    select b.artist_id into v_artist_id
    from public.bookings b
    where b.id = v_payment.booking_id
      and b.customer_id = v_payment.customer_id;

    if not found or v_artist_id is distinct from v_payment.artist_id then
      raise exception 'booking attribution mismatch';
    end if;

    perform 1
    from public.artists a
    where a.id = v_artist_id
    for update;

    if not found then raise exception 'booking artist not found'; end if;

    select * into v_booking
    from public.bookings b
    where b.id = v_payment.booking_id
    for update;

    if not found
       or v_booking.customer_id is distinct from v_payment.customer_id
       or v_booking.artist_id is distinct from v_payment.artist_id
       or coalesce(v_booking.status, '') not in ('held', 'awaiting_payment')
       or v_booking.cover_charge_paid is true
       or v_booking.hold_expires_at is null
       or v_booking.hold_expires_at <= now() then
      raise exception 'booking hold expired, already paid, or no longer payable';
    end if;

    if exists (
      select 1
      from public.bookings b
      where b.artist_id = v_booking.artist_id
        and b.id <> v_booking.id
        and (
          b.status in ('pending', 'confirmed')
          or (
            b.status in ('held', 'awaiting_payment')
            and b.hold_expires_at > now()
          )
        )
        and tstzrange(b.starts_at, b.ends_at, '[)')
          && tstzrange(v_booking.starts_at, v_booking.ends_at, '[)')
    ) then
      raise exception 'appointment slot is no longer available';
    end if;

  elsif v_payment.payment_type = 'membership' then
    null;
  elsif v_payment.payment_type = 'featured_boost' then
    if v_payment.artist_id is null then
      raise exception 'artist attribution missing';
    end if;
    v_days_text := v_payment.metadata->>'boost_days';
    v_days := case
      when v_days_text ~ '^[0-9]{1,3}$'
        then greatest(1, least(365, v_days_text::integer))
      else 30
    end;
  else
    raise exception 'unsupported payment type';
  end if;

  update public.payments
  set status = 'captured',
      provider_payment_id = p_provider_payment_id,
      provider_signature = p_provider_signature
  where id = p_payment_id;

  if v_payment.payment_type = 'cover_charge' then
    update public.bookings
    set cover_charge_paid = true,
        status = 'pending',
        hold_expires_at = null
    where id = v_booking.id
      and customer_id = v_payment.customer_id
      and artist_id = v_payment.artist_id
      and status in ('held', 'awaiting_payment')
      and cover_charge_paid is false
      and hold_expires_at > now();

    if not found then
      raise exception 'booking hold changed during payment finalization';
    end if;

  elsif v_payment.payment_type = 'membership' then
    insert into public.memberships(
      user_id, plan, amount, currency, status, started_at, expires_at
    )
    values (
      v_payment.customer_id,
      'premium',
      v_payment.amount_minor / 100.0,
      v_payment.currency,
      'active',
      now(),
      null
    );

  elsif v_payment.payment_type = 'featured_boost' then
    insert into public.featured_artists(artist_id, active, priority, expires_at)
    values (
      v_payment.artist_id,
      true,
      1,
      now() + make_interval(days => v_days)
    )
    on conflict (artist_id) do update set
      active = true,
      expires_at = greatest(now(), featured_artists.expires_at)
        + make_interval(days => v_days);
  end if;

  return jsonb_build_object('success', true, 'already_processed', false);
end;
$function$;

revoke all on function public.finalize_razorpay_payment(uuid, text, text) from public, anon, authenticated;
grant execute on function public.finalize_razorpay_payment(uuid, text, text) to service_role;
