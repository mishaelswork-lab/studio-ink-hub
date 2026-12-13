# PR #7 Repair Plan and Live-Schema Findings
Date: 2026-12-13
Target project: Supabase `ufvabnxcpxhusbdgunmb` (Tartspace)
Working branch: `repair/pr7-premerge-hardening-2026-12-13`
Status: investigation and repair specification; no production writes.

## Gate decision

PR #7 must not merge or be rebased wholesale. The PR's booking, payment, consent and referral code is incompatible with the currently verified live schema. The migration `drizzle/migrations/0007_lock_ratings_and_referral_discounts.sql` is not safe to apply as written and is not even schema-compatible with the live catalog.

## Verified live schema facts (read-only catalog inspection)

### bookings
The live `public.bookings` columns include:
`id, customer_id, artist_id, design_request_id, starts_at, ends_at, amount_minor, currency, status, hold_expires_at, idempotency_key, created_at, cover_charge_paid`.
There are no live columns matching the PR's direct insert fields `date, time, style, placement, size, description, total_estimate`.

The live SECURITY DEFINER RPC is:
`public.create_booking_hold(uuid,timestamptz,timestamptz,text,text,text,text,text)`.
Its inspected body enforces authenticated caller, locks a non-deleting profile, validates appointment times and inputs, locks active artist, rejects self-booking and mutual blocks, checks idempotency, availability/exceptions and overlaps, then creates the design request and held booking. Preserve this path; do not replace it with a client insert or a weaker wrapper.

### payments
The live `public.payments` columns include:
`id, booking_id, provider, provider_order_id, provider_payment_id, amount_minor, currency, status, created_at, customer_id, artist_id, payment_type, provider_signature, metadata`.
The PR's Edge Functions instead use fields such as `razorpay_order_id`, `amount`, and payment status `pending/completed`; live finalization expects provider `razorpay`, status `created/pending`, amount in minor units, and the `provider_order_id` / `provider_payment_id` fields. The live `payments` table has unique constraints on provider order and payment IDs, but the Edge Functions in the PR do not use those live field names or invoke the existing finalizer. Their direct table updates can partially succeed and leave entitlements inconsistent.
The live SECURITY DEFINER `public.finalize_razorpay_payment(uuid,text,text)` is service-role-only and locks/validates the payment and booking before atomically applying cover-charge, membership or featured-boost entitlements. Route verified payments through this RPC; do not duplicate finalization in multiple non-transactional Edge Function updates.

### consent_records
Live columns are `id,user_id,anon_id,purpose,granted,policy_version,user_agent,created_at`. The table has authenticated INSERT policy allowing a row where `user_id = auth.uid()`; anon insert is also allowed for anonymous consent. This is not immutable server-attested booking evidence.
The PR inserts consent after creating a booking, ignores insert errors, and does not bind the evidence to a booking or persist the exact policy text/hash. This must be redesigned.

### referrals and ratings
The live catalog query found **no `public.referrals` relation** and no `rating` column on `public.artists`. The source migration `20260415054508_d8e883a1-711d-4d84-9e25-c2a5f7341a1b.sql` does define `public.referrals`, but that migration is not reflected in the live catalog/ledger state; this is migration drift, not proof that the feature schema never existed. Migration 0007 therefore cannot be applied to this live schema as written. Do not create a referrals table or add a rating column as a quick fix without reconciling the complete migration history, existing UI contracts, pricing policy, and product decision. The live `reviews` table already has a unique booking constraint, pending/approved/rejected status, a completed-booking customer insert policy, and approved-review public visibility for active artists. Preserve those rules.
The migration also uses the client-settable custom GUC `tart.rating_sync` as a bypass. Replace that design with a non-client-executable private helper / trigger-depth or narrowly scoped database mechanism that cannot be forged by an authenticated caller. Do not grant authenticated execution on trigger helpers.

### Additional verification: AI and reels

- GitHub code search on the current default branch found no application call to `ai-chat` or `tattoo-suggest`. The app's AI Consultant invokes `generate-tattoo-designs`; `tattoo-suggest` appears only in telemetry allow-list strings. This suggests removal is likely safe for current callers, but exact PR-head and native/deployed configuration scans are still required before confirming.
- Live RLS for `reels` includes: public SELECT only when `moderation_status='approved'` and the linked artist has `status='active'`; owner SELECT through `artists.user_id = auth.uid()`; and admin SELECT through `user_roles`. The public discovery hook also filters approved moderation status. This is a sound baseline; still run role-matrix tests and confirm the PR did not alter these policies or broaden grants.
- Live `artists` public SELECT policy is `status='active'`, while the PR frontend uses `application_status='approved'` in places. This is another schema vocabulary mismatch to reconcile in the affected UI files.

## Required repairs

1. **Booking UI and duration**: customer chooses the requested appointment start time; do not ask the customer to choose appointment duration. Set the appointment interval to exactly 60 minutes (`ends_at = starts_at + interval '1 hour'`) using the artist's configured timezone. The current frontend's two-hour duration is wrong and must be replaced. Keep the booking brief and placement/size mapped to the exact RPC parameters. Keep the idempotency key stable across retries.
2. **Artist response window and lifecycle**: distinguish the existing 15-minute pre-payment `held` slot from the artist response window. Once the cover charge is verified/captured, create a `pending` artist decision with a server-set `artist_response_expires_at = accepted-request timestamp + 30 minutes`. The artist receives a push notification and can accept or decline; opening/receiving the notification is never acceptance. An authenticated owning-artist RPC must atomically accept only while pending and before the deadline, then preserve the one-hour appointment interval and reserve it against overlap. A decline or timeout transitions to a terminal cancellation state. The timeout worker must claim expired requests idempotently and initiate the full cover-charge refund through Razorpay; persist refund ID/status and retry safely on transient gateway failures. Do not mark a refund complete until Razorpay confirms it (or webhook reconciliation confirms). Handle race between artist acceptance and timeout/refund with row locks and one atomic state transition so both cannot win. The customer must see request status and refund progress.
3. **Artist alerts**: reuse the existing `push_subscriptions` foundation and audit the current push sender. Add native push support for Android/iOS and web push where supported. Offer opt-in high-priority/urgent notification presentation, custom sound/vibration and an incoming-request screen with accept/decline actions. The app may keep sounding/alerting while foregrounded until dismissed or actioned, but cannot guarantee a phone-call-style ring while backgrounded, in Do Not Disturb, force-stopped or notifications disabled; respect Android notification-channel controls and Apple's notification/critical-alert entitlement rules. Do not promise bypassing device settings. Include deduplication, collapse keys, expiry, and quiet-hours/artist preferences.
4. **Current database gap**: live `create_booking_hold` currently sets a 15-minute hold expiry, while live `artist_confirm_booking(uuid)` only accepts a paid `pending` booking and has no 30-minute deadline or decline/refund path. This must be extended additively and tested; do not overload the 15-minute pre-payment hold as the artist response timer.
5. **Booking consent**: create an additive, append-only booking-consent evidence model, linked by booking ID and authenticated user, recording policy version, immutable policy content hash, server timestamp and consent purpose. A single SECURITY DEFINER transaction should validate caller, booking ownership/status, policy version/hash and accepted=true, then persist consent and advance the booking to the payable state. Revoke direct client INSERT/UPDATE/DELETE on this evidence table. Payment-order creation must require this evidence. The legal text/version/hash must be reviewed and supplied by product/legal owner before it is frozen.
6. **Payment order**: create Razorpay order only for the authenticated booking owner, an unexpired held booking, an existing consent attestation, and server-computed amount in paise. Persist `provider='razorpay'`, `provider_order_id`, `amount_minor`, currency and payment type in the live schema. Enforce idempotency for repeated order requests. Never mark a booking paid based on browser data.
7. **Payment verification**: verify HMAC in constant-time, query Razorpay for authoritative order/payment status and amount, then call the existing service-role-only `finalize_razorpay_payment` exactly once. Ensure capture/authorization semantics match the gateway capture configuration. Handle duplicate callbacks idempotently. Do not separately mutate payments/bookings/entitlements in non-transactional Edge Function code.
8. **Referral feature**: because the live table is absent, keep referral discount disabled in checkout until an additive schema design is approved. The intended design needs unique normalized codes, one referrer per code, one referred customer per redemption, self-referral rejection, atomic one-time redemption tied to the payment/booking, a server-side discount cap sourced from trusted pricing settings, and concurrency-safe per-user issuance limits. No client-side referral creation, validation or consumption.
9. **Artist ratings/reviews**: reconcile current artist display rating source and review moderation semantics first. Live reviews are tied to completed bookings and status (pending/approved); public read is approved-only for active artists. Do not add a second rating source until a migration defines backfill, moderation aggregation, delete/update handling and public visibility. Replace custom GUC bypass with a private non-executable helper.
10. **Removed AI functions**: inventory every frontend `functions.invoke`, direct URL, scheduled job, workflow, database trigger and config reference to `ai-chat` and `tattoo-suggest`. Removal is allowed only after replacement/feature flag and caller tests prove no dangling paths. Search on the exact PR branch is required; a default-branch-only search is not sufficient.
11. **Reels**: test anon, customer, artist owner, other artist and admin against pending/rejected/active artists and private/unpublished reels. Frontend filtering is not a security boundary; RLS must enforce approved public visibility.
12. **Branch reconciliation**: selectively cherry-pick or reimplement only reviewed files from main onto this repair branch. Never merge the 363-ahead/6-behind histories wholesale. Resolve each conflict with the audited branch as the security baseline.
13. **Verification**: add ephemeral PostgreSQL/Supabase integration fixtures that mirror the live table/column/function contracts. Run SQL migrations, TypeScript, lint, unit tests, Edge Function checks, RLS matrix tests, booking concurrency/idempotency tests, consent tampering tests, Razorpay duplicate/expiry/amount mismatch tests and caller scans. Mark any live provider/device test as not tested unless actually run.

### Push notification implementation findings

The repo already has a web-push foundation (`src/lib/push.ts`, `push_subscriptions`, `send-push`, and a booking-reminders sender), but it is not ready for the requested artist alert:
- `src/lib/push.ts` contains a placeholder VAPID public key fallback; registration must fail closed when a real server-provided key is unavailable rather than attempt the placeholder.
- The current subscription model stores Web Push endpoint/keys only. It does not register native APNs/FCM device tokens, so native push delivery is not established.
- Existing `send-push` accepts only internal cron/service-role bearer secrets, which is a useful server-only boundary. Reuse a shared sender rather than creating another unrestricted endpoint.
- Existing booking-reminders code still selects legacy booking columns (`date`, `time`, `customer_name`) absent from the verified live `bookings` table. Do not copy this function as the basis for artist-request alerts; refactor it against `starts_at`/`ends_at` and current ownership joins.
- Push payloads should carry only opaque booking IDs and a deep-link path; the app must fetch authorized booking details after sign-in. Never include sensitive tattoo/health/design descriptions in lock-screen notification text.

## Explicit non-actions

- No production SQL/migration was applied.
- No Edge Function was deployed.
- No live Razorpay charge/refund or credential change was made.
- No PR was merged or closed.
- No live records were read or modified; catalog/function definitions only.
- This document is not legal advice or final indemnity wording. Legal enforceability and consumer/health/privacy obligations require qualified review in India before release.

## Owner inputs needed before final implementation
- Approve the exact booking-consent/waiver text and policy version/hash (legal review).
- Approve the proposed high-priority notification preference defaults (recommend opt-in persistent foreground alert; device notification settings always respected).
- Confirm refund policy details beyond the stated full cover-charge refund after 30 minutes without acceptance (e.g. payment gateway fees and timing; recommend customer receives the full cover charge).
- Confirm whether referral discounts are required for launch; recommendation is to disable them until the absent live schema and atomic redemption path are implemented and tested.
