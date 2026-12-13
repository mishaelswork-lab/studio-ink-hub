# Live security and operational findings — 13 Dec 2026

Scope: read-only inspection of the approved Tartspace project `ufvabnxcpxhusbdgunmb` and the repair branch. No production SQL, deployment, secrets, or user data were changed.

## P1 — Account deletion is not deployable safely in the current live state

The repair-branch deletion Edge Function calls `public.prepare_account_deletion(uuid)` and expects the database to preserve reported conversations and return `preserved_reported_conversations`.

Live checks show:
- The only deployed Edge Functions are `verify-razorpay-payment` and `create-razorpay-order`; `delete-account` is not deployed.
- The live database does not contain `private.user_reference_map` or `private.message_report_evidence`.
- The live database has no message-evidence capture trigger.
- Booking/payment durable reference columns are absent.
- The live `prepare_account_deletion` function does not contain the reported-conversation preservation path. Its current body deletes participant conversations/messages and nulls customer links on bookings/payments.

The intended additive migration exists on the repair branch at `supabase/migrations/20261209120000_user_references_and_message_evidence.sql`, with an isolated PostgreSQL fixture/test at `scripts/test-account-deletion-evidence-fixture.sql` and `scripts/test-account-deletion-evidence.sql`. It is not in live migration history.

**Required order:** use the project Supabase CLI to generate/verify migration workflow and reconcile migration history; rerun the isolated test; obtain explicit owner approval for production migration; verify live schema/function/trigger; only then deploy `delete-account` and verify Auth deletion + retained report evidence. Do not deploy the Edge Function before the database migration. Keep the support-email request path available until the in-app path is live and tested.

## P1 — Report INSERT grants expose moderator-only columns

Live `content_reports` RLS has an INSERT policy requiring the authenticated reporter, pending status, and null `reviewed_by`. However, authenticated currently has INSERT privilege on every column, including `admin_notes` and `reviewed_at`. The policy does not require those two fields to be null. A direct API caller can therefore populate moderator-only metadata on a pending report.

**Recommended additive fix:** revoke table-level INSERT from authenticated and grant INSERT only on `reporter_id, content_type, content_id, reason, details`; retain defaults for id/created_at/status and keep the existing RLS check. Verify the application insert still works and direct attempts to set `admin_notes`, `reviewed_at`, `reviewed_by`, or `status` fail. Do not change the admin update policy. Create the migration with `supabase migration new` when the CLI is available; do not apply it to production without explicit approval.

## Reminder delivery idempotency — required before scheduler activation

The current `booking-reminders` function queries confirmed bookings in the next 75 minutes and sends reminders when the rounded remaining time is within one minute of 60, 30, or 15 minutes. It has no durable delivery record, so repeated scheduler invocations can send the same reminder again.

Recommended design:
- Private, service-role-only delivery table with unique key `(booking_id, reminder_offset_minutes)`, allowed offsets 60/30/15, timestamps, attempt count, state, lease, and bounded error metadata.
- A single service-role-only database claim RPC atomically inserts/claims a due reminder and uses row locks/lease expiry so concurrent scheduler runs cannot claim the same row.
- Record successful provider acceptance and delivery attempts; retry only known failures with bounded backoff. An ambiguous process crash after provider acceptance but before recording success can still cause a duplicate: Web Push does not provide an end-to-end exactly-once guarantee. Keep a deterministic notification tag based on booking ID + offset so clients can replace duplicate visible notifications.
- Do not put tattoo/design details or other sensitive content in lock-screen payloads.
- Do not enable the scheduler until the migration, Edge Function, retry behavior and duplicate/concurrency tests pass.

The Supabase CLI is not installed in this environment and external network access from the working container is unavailable. Per the Supabase project workflow, a migration must be created with `supabase migration new`; therefore no migration filename was improvised and no DDL was added to production. The next safe step is to restore the CLI in the repo's normal development environment, create the migration properly, then run the ephemeral PostgreSQL CI suite.

## Additional access-control checks

- Bookings: client roles have SELECT only; RLS restricts rows to customer, artist owner, or admin.
- Messages: participant SELECT/INSERT; UPDATE column grant is `read_at` only, with participant/block checks.
- Conversations: participant-only SELECT with mutual-block exclusion.
- User blocks: owner-only SELECT/INSERT/DELETE.
- Reviews: customer insert requires completed booking; public SELECT requires approved review and active artist.
- Reels: public SELECT requires approved moderation status and active artist.
- Storage buckets `portfolio-private` and `portfolio-reels` are private. Object policies restrict access to the owning artist and path; avatar object access is scoped to the authenticated user's own avatar path.
- Account deletion RPC is service-role-only in live ACL. This is appropriate; do not grant authenticated execution.


## P1 — Booking permission/consent is not enforced by the live payment path

A fresh read-only inspection of the live deployed Edge Functions and database confirms:
- Live `create-razorpay-order` checks booking ownership, unpaid state, allowed booking status, and hold expiry, but does not require a booking-linked consent record before creating a Razorpay order.
- Live `verify-razorpay-payment` verifies the Razorpay signature, order/payment attribution, captured gateway status, then calls the canonical finalizer; it does not independently check booking consent.
- Live `public.consent_records` has no `booking_id`, accepted-document hash/content reference, or booking-specific timestamp fields. It is a generic purpose/policy-version record.
- The repair branch's current `src/pages/BookingPage.tsx` has no permission-slip acceptance checkbox or consent write. PR #7's main-only change adds a checkbox/consent insert, but that is unmerged and does not provide server-side enforcement. The current repair-branch order Edge Function also has no consent check.

**Impact:** a client can call the authenticated order endpoint directly for an otherwise eligible held booking without proving acceptance of the booking permission document. A frontend checkbox alone would not close this gap.

**Required safe implementation:** after the lawyer approves the exact permission wording and policy version, add append-only booking-linked evidence (booking/customer, exact policy version and content hash/reference, accepted=true, trusted server timestamp); record it through a narrowly scoped server/database operation; require that evidence in the authoritative payment-order creation path and, defensively, in payment finalization. Deny direct client mutation of evidence. Bind the accepted version to the booking and retain it with the booking's legally required records. Add tests for missing consent, wrong customer/booking, changed policy version, duplicate submissions, and direct API bypass. Do not deploy or apply production DDL until reviewed and explicitly approved.


## Verification and status

- Verified: live schema objects/columns, migration history, Edge Function inventory, table grants, RLS policies and storage object policies using read-only queries.
- Failed / gap found: in-app deletion Edge Function is not deployed; required account-reference/evidence migration is absent live; report INSERT grants allow setting moderator-only columns.
- Not tested: production browser role tests, real Web Push delivery, physical devices, Razorpay sandbox and account deletion end-to-end.
- Not changed: production database, Edge Functions, secrets, scheduler, payments, DNS, branches/PR merge state.

## Source files

- `supabase/migrations/20261209120000_user_references_and_message_evidence.sql`
- `scripts/test-account-deletion-evidence-fixture.sql`
- `scripts/test-account-deletion-evidence.sql`
- `supabase/functions/delete-account/index.ts`
- `supabase/functions/booking-reminders/index.ts`


## Extended live checks

- Artist profiles: public SELECT is limited to active artists; owners read their own profile and admins have a separate read policy.
- Portfolio items: public SELECT requires approved portfolio content and an active artist; owner insert is forced to `approved = false`; owner delete and admin review paths are separate.
- Artist certifications: public SELECT requires verified certification and an active artist; owner insert is forced unverified; only admins can update verification.
- Designs: public SELECT requires `is_public = true` and either no artist owner or an active artist.
- Featured artists: public SELECT requires active, unexpired feature and active artist.
- Platform settings: public read is limited to the explicit safe key allow-list; insert/update are admin-only.
- `artist_leads`, `availability_exceptions`, `instagram_connections`, and `instagram_oauth_states` have RLS enabled, no client policies, and no `anon`/`authenticated` table privileges in the inspected live grants. They are backend-only/fail-closed.
- `admin_audit_log` has authenticated SELECT only, protected by admin RLS; no client insert/update/delete grant was found.


## P1 — Razorpay order creation is not retry-safe across ambiguous failures

A branch-source review of `create-razorpay-order`, `verify-razorpay-payment`, and all three checkout callers (cover charge, membership, featured boost) found:

- The order Edge Function calculates prices and entitlements server-side and validates booking/customer or artist ownership before checkout. Preserve these checks.
- It currently creates the Razorpay order first, then inserts the corresponding `payments` row. If the provider creates the order but the database insert fails or times out, the provider order is orphaned and the customer is told not to retry.
- The order request does not include a stable provider receipt or idempotency identity. Cover-charge UI generates a new booking-hold key for a new hold; membership and featured-boost callers also send no payment-attempt key. None of these client patterns provides cross-session retry safety.
- Verification checks HMAC signature, order ownership, INR currency, recorded amount, provider captured status and then invokes `finalize_razorpay_payment`. Keep this as the sole successful payment finalizer; do not add a second success mutation path.
- The live payments schema inspected earlier has no provider-receipt or request-idempotency columns. No payment-recovery migration or Edge Function was changed in this task.

**Required design before implementation:** create a durable payment-attempt row and unique request identity before contacting Razorpay; derive a unique provider receipt from the attempt ID (within Razorpay's receipt length limit); use a transactional claim/lease to prevent concurrent duplicate provider calls; on ambiguous provider responses, recover by querying Razorpay orders by that receipt and validate amount, currency, notes and ownership before reusing the order. If no matching order exists, retry with the same receipt and handle duplicate-receipt responses by looking up the existing order. Persist the recovered order against the same payment attempt. Keep the existing signature/capture checks and canonical finalizer unchanged.

The idempotency-key lifecycle must be defined separately for booking cover charges, lifetime membership and featured boosts. A retry must reuse the same intent key; a genuinely new purchase must create a new key. Never accept a client-supplied amount or treat client-side locks as authoritative.

**Required tests:** concurrent same-key requests create one attempt/order; same key with altered user/type/booking/artist/amount is rejected; provider timeout before/after order creation recovers by receipt; DB write failure after provider success recovers; duplicate receipt resolves to the original order; provider lookup mismatch fails closed; captured verification remains idempotent; finalizer failure never triggers a second charge; separate purchase intent gets a separate order.

**Environment limit:** the Supabase CLI and a local repository checkout are unavailable in this working environment. The payment recovery schema is not yet grounded in a generated migration or disposable full-schema fixture. Do not improvise a production migration or alter deployed functions. Resume in the normal repo workspace with the Supabase CLI, create the migration using `supabase migration new`, add an isolated PostgreSQL test fixture/workflow, then implement the Edge Function and caller changes together.


## Payment order persistence/recovery fix — prepared and CI-verified on repair branch

The original failure window is closed in the repair-branch implementation:

1. The Edge Function now calculates and validates the server-authoritative purchase first, then inserts a durable `payments` attempt row **before** calling Razorpay. This uses the existing nullable `provider_order_id` column and primary-key `id`; no live schema change is required.
2. A deterministic payment-attempt UUID is derived from authenticated user + payment type + client intent key. Concurrent retries with the same intent converge on the same primary key; the stored row is checked against customer, artist, booking, amount, currency, payment type and metadata before reuse.
3. A stable Razorpay receipt is derived from the payment UUID (37 characters, within the provider's 40-character maximum) and is sent with the provider order request.
4. Before creating an order, the function queries Razorpay by receipt. If a prior provider call succeeded but its order ID was not persisted, retry recovers the same order, verifies receipt/amount/currency/user/payment-attempt/payment-type notes, then links it to the already-existing payment row.
5. If concurrent requests race to create the same receipt, a provider duplicate/error is followed by receipt lookup rather than a second unrelated order.
6. If the provider order is created but writing `provider_order_id` fails, the durable payment row and receipt remain. The endpoint fails closed and instructs the client to retry the **same** attempt; retry reconciles the existing provider order.
7. Booking checkout keeps the same booking hold and payment intent across a same-page retry when the booking details are unchanged. Membership and featured-boost callers now persist a client intent key in local storage; successful featured activation clears its key. A successful lifetime membership key remains stable to avoid accidentally creating a second lifetime purchase.

Existing server-side pricing, booking/artist ownership checks, HMAC signature verification, captured-payment validation and `finalize_razorpay_payment` are preserved. The canonical finalizer remains the sole successful payment state mutation.

### Verification
- [x] Live schema read-only check confirmed `payments.id` is UUID primary key and `provider_order_id` is nullable with a unique constraint; `metadata` is non-null JSONB. No migration needed for this implementation.
- [x] Added unit tests for deterministic attempt IDs, receipt length/stability, and rejection of provider order receipt/amount/currency/owner/payment-attempt mismatches.
- [x] CI run 49131577141 passed: changed-file lint, app/tooling TypeScript, production build, payment helper Deno tests, Edge Function type-check and app unit tests. npm-lockfile-sync skipped by design.
- [x] Existing isolated booking lifecycle workflow run 49131577143 passed.
- [x] Existing isolated content-report grants workflow run 49131577150 passed.
- [ ] Razorpay sandbox tests for provider create success + DB link failure, concurrent same-key requests, duplicate receipt lookup and delayed order-list visibility. No sandbox transaction was run.
- [ ] Deploy Edge Function and web/native client together only after explicit owner approval. Deploying the new Edge Function alone would reject older clients that do not yet send `idempotency_key`.
- [ ] End-to-end verification on Tartspace production after deployment, using test-mode credentials only.

No production migration, Edge Function deployment, payment charge/refund, credential change or secret read was performed.
