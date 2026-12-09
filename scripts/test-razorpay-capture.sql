\set ON_ERROR_STOP on
insert into public.artists(id,user_id,slug,name,status) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','artist-a','Artist A','active'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','artist-b','Artist B','active');
-- Fixed UTC windows safely in the future relative to CI execution.
insert into public.bookings(id,customer_id,artist_id,starts_at,ends_at,status,hold_expires_at,cover_charge_paid) values
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000010','20000000-0000-4000-8000-000000000001',now()+interval '2 days',now()+interval '2 days 1 hour','held',now()-interval '1 minute',false),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000001',now()+interval '3 days',now()+interval '3 days 1 hour','held',now()+interval '10 minutes',false),
 ('30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000012','20000000-0000-4000-8000-000000000001',now()+interval '4 days',now()+interval '4 days 1 hour','held',now()+interval '10 minutes',false),
 ('30000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000013','20000000-0000-4000-8000-000000000002',now()+interval '5 days',now()+interval '5 days 1 hour','held',now()+interval '10 minutes',false);
-- A confirmed booking overlaps hold #2. Hold #3 is free; hold #1 has expired.
insert into public.bookings(id,customer_id,artist_id,starts_at,ends_at,status,hold_expires_at) values
 ('30000000-0000-4000-8000-000000000020','10000000-0000-4000-8000-000000000020','20000000-0000-4000-8000-000000000001',now()+interval '3 days 30 minutes',now()+interval '3 days 90 minutes','confirmed',null);
insert into public.payments(id,booking_id,provider,provider_order_id,amount_minor,currency,status,customer_id,artist_id,payment_type) values
 ('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','razorpay','order_expired',50000,'INR','created','10000000-0000-4000-8000-000000000010','20000000-0000-4000-8000-000000000001','cover_charge'),
 ('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','razorpay','order_overlap',50000,'INR','created','10000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000001','cover_charge'),
 ('40000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000003','razorpay','order_valid',50000,'INR','created','10000000-0000-4000-8000-000000000012','20000000-0000-4000-8000-000000000001','cover_charge'),
 ('40000000-0000-4000-8000-000000000004',null,'razorpay','order_membership',99900,'INR','created','10000000-0000-4000-8000-000000000014',null,'membership'),
 ('40000000-0000-4000-8000-000000000005',null,'razorpay','order_boost',25000,'INR','created','10000000-0000-4000-8000-000000000015','20000000-0000-4000-8000-000000000002','featured_boost');
-- Function must reject non-service callers.
select set_config('request.jwt.claim.role','authenticated',false);
do $deny$
begin
 perform public.finalize_razorpay_payment('40000000-0000-4000-8000-000000000003','pay_denied','sig');
 raise exception 'authenticated role unexpectedly finalized payment';
exception when insufficient_privilege then null;
end $deny$;
select set_config('request.jwt.claim.role','service_role',false);
-- Expired hold: failure must leave payment and booking unchanged.
do $$
begin
 begin
  perform public.finalize_razorpay_payment('40000000-0000-4000-8000-000000000001','pay_expired','sig');
  raise exception 'expired hold unexpectedly finalized';
 exception when others then
  if sqlerrm = 'expired hold unexpectedly finalized' then raise; end if;
 end;
 if (select status from public.payments where id='40000000-0000-4000-8000-000000000001') <> 'created' then raise exception 'expired payment was mutated'; end if;
 if (select status from public.bookings where id='30000000-0000-4000-8000-000000000001') <> 'held' then raise exception 'expired booking was mutated'; end if;
end $$;
-- Overlapping confirmed booking: failure must leave payment un-captured.
do $$
begin
 begin
  perform public.finalize_razorpay_payment('40000000-0000-4000-8000-000000000002','pay_overlap','sig');
  raise exception 'overlapping hold unexpectedly finalized';
 exception when others then
  if sqlerrm = 'overlapping hold unexpectedly finalized' then raise; end if;
 end;
 if (select status from public.payments where id='40000000-0000-4000-8000-000000000002') <> 'created' then raise exception 'overlap payment was mutated'; end if;
end $$;
-- Valid capture succeeds; exact retry is idempotent; a different payment ID is rejected.
do $$
declare r jsonb;
begin
 r := public.finalize_razorpay_payment('40000000-0000-4000-8000-000000000003','pay_valid','sig');
 if r->>'success' <> 'true' or r->>'already_processed' <> 'false' then raise exception 'valid capture result incorrect: %',r; end if;
 if (select status from public.bookings where id='30000000-0000-4000-8000-000000000003') <> 'pending' then raise exception 'valid booking not pending'; end if;
 if (select hold_expires_at from public.bookings where id='30000000-0000-4000-8000-000000000003') is not null then raise exception 'paid booking hold not cleared'; end if;
 r := public.finalize_razorpay_payment('40000000-0000-4000-8000-000000000003','pay_valid','sig');
 if r->>'already_processed' <> 'true' then raise exception 'idempotent retry failed'; end if;
 begin
  perform public.finalize_razorpay_payment('40000000-0000-4000-8000-000000000003','pay_other','sig');
  raise exception 'different payment ID unexpectedly accepted';
 exception when others then
  if sqlerrm = 'different payment ID unexpectedly accepted' then raise; end if;
 end;
end $$;
-- Membership and featured boost paths remain functional.
select public.finalize_razorpay_payment('40000000-0000-4000-8000-000000000004','pay_membership','sig');
update public.payments set metadata='{"boost_days":45}' where id='40000000-0000-4000-8000-000000000005';
select public.finalize_razorpay_payment('40000000-0000-4000-8000-000000000005','pay_boost','sig');
do $$
begin
 if (select count(*) from public.memberships where user_id='10000000-0000-4000-8000-000000000014' and status='active') <> 1 then raise exception 'membership entitlement missing'; end if;
 if not exists(select 1 from public.featured_artists where artist_id='20000000-0000-4000-8000-000000000002' and active and expires_at > now()+interval '44 days') then raise exception 'featured boost entitlement missing'; end if;
 if has_function_privilege('anon','public.finalize_razorpay_payment(uuid,text,text)','EXECUTE')
  or has_function_privilege('authenticated','public.finalize_razorpay_payment(uuid,text,text)','EXECUTE') then
  raise exception 'payment finalizer exposed to client role';
 end if;
 if not has_function_privilege('service_role','public.finalize_razorpay_payment(uuid,text,text)','EXECUTE') then raise exception 'service role lacks finalizer permission'; end if;
end $$;
select 'Razorpay capture guard tests passed' as result;
