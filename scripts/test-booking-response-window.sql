\set ON_ERROR_STOP on
do $$
declare
  v_artist_user uuid := gen_random_uuid();
  v_other_user uuid := gen_random_uuid();
  v_customer uuid := gen_random_uuid();
  v_artist uuid := gen_random_uuid();
  v_booking_accept uuid := gen_random_uuid();
  v_booking_decline uuid := gen_random_uuid();
  v_booking_timeout uuid := gen_random_uuid();
  v_booking_missing_payment uuid := gen_random_uuid();
  v_payment_decline uuid;
  v_payment_timeout uuid;
  v_refund_id uuid;
  v_count integer;
  v_status text;
begin
  insert into public.profiles(id) values (v_customer);
  insert into public.artists(id,user_id,status) values (v_artist,v_artist_user,'active');

  -- A direct client/table insert must not bypass the fixed appointment duration.
  begin
    insert into public.bookings(customer_id,artist_id,starts_at,ends_at,status)
    values (v_customer,v_artist,now()+interval '10 days',now()+interval '10 days 2 hours','held');
    raise exception 'Two-hour booking unexpectedly passed database enforcement';
  exception when sqlstate '22023' then
    null;
  end;

  insert into public.bookings(id,customer_id,artist_id,starts_at,ends_at,status,cover_charge_paid)
  values (v_booking_accept,v_customer,v_artist,now()+interval '2 days',now()+interval '2 days 1 hour','held',false);
  update public.bookings set status='pending',cover_charge_paid=true where id=v_booking_accept;
  if (select artist_response_deadline_at from public.bookings where id=v_booking_accept) is null then
    raise exception 'Paid booking did not receive response deadline';
  end if;
  perform set_config('request.jwt.claim.sub',v_artist_user::text,true);
  perform * from public.artist_confirm_booking(v_booking_accept);
  if (select status from public.bookings where id=v_booking_accept) <> 'confirmed' then
    raise exception 'Artist acceptance failed';
  end if;

  insert into public.bookings(id,customer_id,artist_id,starts_at,ends_at,status,cover_charge_paid)
  values (v_booking_decline,v_customer,v_artist,now()+interval '3 days',now()+interval '3 days 1 hour','held',false);
  update public.bookings set status='pending',cover_charge_paid=true where id=v_booking_decline;
  insert into public.payments(booking_id,provider,provider_order_id,provider_payment_id,amount_minor,currency,status,customer_id,artist_id,payment_type)
  values(v_booking_decline,'razorpay','order_decline','pay_decline',25000,'INR','captured',v_customer,v_artist,'cover_charge')
  returning id into v_payment_decline;
  perform * from public.artist_decline_booking(v_booking_decline);
  if (select status from public.bookings where id=v_booking_decline) <> 'cancelled'
     or (select cancellation_reason from public.bookings where id=v_booking_decline) <> 'artist_declined' then
    raise exception 'Artist decline did not cancel booking with correct reason';
  end if;
  if not exists (select 1 from public.booking_refund_requests where payment_id=v_payment_decline and amount_minor=25000 and status='queued') then
    raise exception 'Artist decline did not queue exact full refund';
  end if;

  insert into public.bookings(id,customer_id,artist_id,starts_at,ends_at,status,cover_charge_paid)
  values (v_booking_timeout,v_customer,v_artist,now()+interval '4 days',now()+interval '4 days 1 hour','held',false);
  update public.bookings set status='pending',cover_charge_paid=true where id=v_booking_timeout;
  update public.bookings set artist_response_deadline_at=now()-interval '1 minute' where id=v_booking_timeout;
  insert into public.payments(booking_id,provider,provider_order_id,provider_payment_id,amount_minor,currency,status,customer_id,artist_id,payment_type)
  values(v_booking_timeout,'razorpay','order_timeout','pay_timeout',31000,'INR','captured',v_customer,v_artist,'cover_charge')
  returning id into v_payment_timeout;
  -- A malformed expired booking without a captured payment must remain pending,
  -- but must not block other valid timeouts in the same worker batch.
  insert into public.bookings(id,customer_id,artist_id,starts_at,ends_at,status,cover_charge_paid)
  values (v_booking_missing_payment,v_customer,v_artist,now()+interval '5 days',now()+interval '5 days 1 hour','held',false);
  update public.bookings set status='pending',cover_charge_paid=true,
    artist_response_deadline_at=now()-interval '2 minutes'
  where id=v_booking_missing_payment;

  perform set_config('request.jwt.claim.role','service_role',true);
  v_count := public.expire_unanswered_bookings(20);
  if v_count <> 1 then raise exception 'Timeout worker expected to expire one booking, got %',v_count; end if;
  if (select status from public.bookings where id=v_booking_timeout) <> 'cancelled'
     or (select cancellation_reason from public.bookings where id=v_booking_timeout) <> 'artist_timeout' then
    raise exception 'Timeout did not cancel booking with correct reason';
  end if;
  if not exists (select 1 from public.booking_refund_requests where payment_id=v_payment_timeout and amount_minor=31000) then
    raise exception 'Timeout did not queue exact full refund';
  end if;
  if (select status from public.bookings where id=v_booking_missing_payment) <> 'pending' then
    raise exception 'Booking without captured payment must remain pending for reconciliation';
  end if;

  select refund_request_id into v_refund_id
  from public.claim_booking_refund();
  if v_refund_id is null then raise exception 'Refund worker could not claim queued request'; end if;
  perform public.record_booking_refund_result(v_refund_id,'submitted','rfnd_fixture_001',null);
  if (select status from public.booking_refund_requests where id=v_refund_id) <> 'submitted' then
    raise exception 'Refund submission state was not persisted';
  end if;
  perform public.record_booking_refund_result(v_refund_id,'processed','rfnd_fixture_001',null);
  if (select status from public.booking_refund_requests where id=v_refund_id) <> 'processed' then
    raise exception 'Processed refund state was not persisted';
  end if;

  perform set_config('request.jwt.claim.sub',v_other_user::text,true);
  begin
    perform * from public.artist_confirm_booking(v_booking_accept);
    raise exception 'Unauthorized artist unexpectedly confirmed booking';
  exception when sqlstate '42501' then
    null;
  end;
  if has_table_privilege('authenticated','public.booking_refund_requests','SELECT') then
    raise exception 'Authenticated role unexpectedly has refund queue access';
  end if;
end $$;
select 'booking response/refund regression tests passed' as result;
