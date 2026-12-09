#!/usr/bin/env bash
set -euo pipefail
DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
ARTIST_A="20000000-0000-4000-8000-000000000001"
ARTIST_B="20000000-0000-4000-8000-000000000002"
CUSTOMER_A="10000000-0000-4000-8000-000000000101"
CUSTOMER_B="10000000-0000-4000-8000-000000000102"
BOOKING_A="30000000-0000-4000-8000-000000000101"
BOOKING_B="30000000-0000-4000-8000-000000000102"
PAYMENT_A="40000000-0000-4000-8000-000000000101"
BOOKING_C="30000000-0000-4000-8000-000000000103"
PAYMENT_C="40000000-0000-4000-8000-000000000103"

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
insert into public.bookings(id,customer_id,artist_id,starts_at,ends_at,status,hold_expires_at,cover_charge_paid)
values ('$BOOKING_A','$CUSTOMER_A','$ARTIST_A',now()+interval '8 days',now()+interval '8 days 1 hour','held',now()+interval '10 minutes',false);
insert into public.payments(id,booking_id,provider,provider_order_id,amount_minor,currency,status,customer_id,artist_id,payment_type)
values ('$PAYMENT_A','$BOOKING_A','razorpay','order_concurrent_slot',50000,'INR','created','$CUSTOMER_A','$ARTIST_A','cover_charge');
SQL

# A competing booking transaction acquires the same artist lock first, then
# commits an overlapping confirmed appointment. The finalizer must wait and
# reject capture after observing the committed conflict.
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
begin;
select id from public.artists where id='$ARTIST_A' for update;
select pg_sleep(2);
insert into public.bookings(id,customer_id,artist_id,starts_at,ends_at,status)
values ('$BOOKING_B','$CUSTOMER_B','$ARTIST_A',now()+interval '8 days 30 minutes',now()+interval '8 days 90 minutes','confirmed');
commit;" >/tmp/razorpay-slot-lock.log 2>&1 &
LOCK_PID=$!
sleep 0.3
set +e
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
select set_config('request.jwt.claim.role','service_role',false);
select public.finalize_razorpay_payment('$PAYMENT_A','pay_concurrent_slot','sig');" >/tmp/razorpay-slot-finalize.log 2>&1
FINALIZE_STATUS=$?
set -e
wait "$LOCK_PID"
if [ "$FINALIZE_STATUS" -eq 0 ]; then
  echo "ERROR: finalizer accepted a slot made unavailable while it waited for the artist lock"
  cat /tmp/razorpay-slot-finalize.log
  exit 1
fi
grep -q "appointment slot is no longer available" /tmp/razorpay-slot-finalize.log
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
do \$verify\$
begin
 if (select status from public.payments where id='$PAYMENT_A') <> 'created' then raise exception 'concurrent conflict mutated payment'; end if;
 if (select status from public.bookings where id='$BOOKING_A') <> 'held' then raise exception 'concurrent conflict mutated held booking'; end if;
end
\$verify\$;"
echo "Concurrent competing booking lock test passed"

# Duplicate callback race: two independent sessions finalize the same payment.
psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
insert into public.bookings(id,customer_id,artist_id,starts_at,ends_at,status,hold_expires_at,cover_charge_paid)
values ('$BOOKING_C','$CUSTOMER_B','$ARTIST_B',now()+interval '9 days',now()+interval '9 days 1 hour','held',now()+interval '10 minutes',false);
insert into public.payments(id,booking_id,provider,provider_order_id,amount_minor,currency,status,customer_id,artist_id,payment_type)
values ('$PAYMENT_C','$BOOKING_C','razorpay','order_duplicate_race',50000,'INR','created','$CUSTOMER_B','$ARTIST_B','cover_charge');
SQL
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
select set_config('request.jwt.claim.role','service_role',false);
select public.finalize_razorpay_payment('$PAYMENT_C','pay_duplicate_race','sig');" >/tmp/razorpay-duplicate-a.log 2>&1 &
P1=$!
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
select set_config('request.jwt.claim.role','service_role',false);
select public.finalize_razorpay_payment('$PAYMENT_C','pay_duplicate_race','sig');" >/tmp/razorpay-duplicate-b.log 2>&1 &
P2=$!
wait "$P1"
wait "$P2"
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
do \$verify\$
begin
 if (select status from public.payments where id='$PAYMENT_C') <> 'captured' then raise exception 'duplicate callback did not capture exactly once'; end if;
 if (select status from public.bookings where id='$BOOKING_C') <> 'pending' then raise exception 'duplicate callback booking state invalid'; end if;
end
\$verify\$;"
echo "Concurrent duplicate callback idempotency test passed"
