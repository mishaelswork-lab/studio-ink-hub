# Booking response and refund lifecycle

Status: implementation prepared on the repair branch; not deployed and not applied to Tartspace production.

## Product contract

- Customer selects a start time; the appointment duration is fixed at 60 minutes.
- The existing 15-minute hold applies only before payment.
- Once Razorpay payment is verified and the booking becomes `pending`, the database starts a 30-minute artist response deadline.
- The artist can accept or decline during that window.
- Acceptance changes the booking to `confirmed` only while the deadline is still in the future.
- Decline or timeout changes the booking to `cancelled`, records a cancellation reason, and atomically creates one full-cover-charge refund request.
- A booking is not treated as refunded merely because the refund was requested or accepted by Razorpay. The refund worker reconciles the provider's final `processed` state.

## Implementation

### Database migration

`supabase/migrations/20261213100000_artist_response_window_and_refund_outbox.sql`

- Adds `artist_response_deadline_at`, `artist_responded_at`, and `cancellation_reason` additively.
- Enforces exactly one-hour booking intervals with a database trigger on insert/reschedule, preserving historical rows without allowing modified clients to create longer new appointments.
- Starts the response deadline in a trigger when verified payment changes the booking to paid/pending. Existing paid/pending rows receive a 30-minute grace window when the migration is eventually applied.
- Replaces `artist_confirm_booking(uuid)` with a row-locked, deadline-enforcing version.
- Adds owner-authorized `artist_decline_booking(uuid)`.
- Adds service-role-only `expire_unanswered_bookings(integer)`; it uses row locks and `SKIP LOCKED` to avoid racing artist acceptance. An expired booking missing its captured payment record remains pending for reconciliation but no longer aborts the entire timeout batch.
- Adds a private `booking_refund_requests` outbox with unique payment and idempotency constraints, no client grants, and RLS enabled.
- Adds service-role-only claim/result RPCs for the refund worker.

### Edge Function

`supabase/functions/process-booking-refunds/index.ts`

- Requires a service-role or cron-secret bearer token.
- Expires overdue paid bookings and claims refund jobs using a lease.
- Initiates a full refund against the captured Razorpay payment using the stored amount and the same `X-Refund-Idempotency` key on retries.
- Reconciles submitted refunds against Razorpay's refund-detail endpoint in bounded, oldest-first batches.
- Applies a polling backoff to pending/provider-error responses so a small set of pending refunds cannot monopolize every scheduled run.
- Only records `processed` after Razorpay reports the refund's final processed state.
- Leaves uncertain network outcomes retryable under the same idempotency key; attribution mismatches and exhausted retries go to manual review.

Razorpay's documented refund API supports `X-Refund-Idempotency`; retries must reuse the same key and identical body. Normal refunds may remain pending before they are processed. See https://github.com/razorpay/markdown-docs/blob/master/api/refunds/normal-refunds-idempotent.md and https://github.com/razorpay/markdown-docs/blob/master/api/refunds.md.

### Artist UI

`src/pages/ArtistDashboard.tsx` now exposes Accept and Decline actions for paid pending requests and displays the response deadline when present. The decline action invokes the new RPC; the backend remains authoritative. The Decline button is rendered alongside Accept, and the UI uses the RPC's returned cancellation reason so a late decline is not mislabeled as an ordinary artist decline.

### Booking reminders

`supabase/functions/booking-reminders/index.ts` now queries the canonical `bookings.starts_at` timestamp and formats reminder times in the platform's India time zone. The former `date`, `time`, and `customer_name` selections do not exist in the verified booking schema and have been removed. This function still requires its protected scheduler and configured web-push credentials before reminders can be delivered.

### Isolated regression tests

- `scripts/test-booking-response-window-fixture.sql` creates a minimal disposable PostgreSQL/Auth fixture.
- `scripts/test-booking-response-window.sql` covers one-hour duration enforcement, deadline creation, artist acceptance, decline, timeout, full-refund queue amount, missing-payment isolation, refund claim/submission/processed state, wrong-artist denial and private refund queue privileges.
- `.github/workflows/booking-lifecycle-tests.yml` runs the migration and assertions on ephemeral PostgreSQL 17. It does not connect to Tartspace production. The first runs exposed ambiguous PL/pgSQL output-column references in the refund claim RPC (`status`, then `attempts`), both qualified; a later run caught and corrected a malformed dollar-quote delimiter in the duration trigger. The corrected migration and expanded lifecycle assertion script passed in GitHub Actions run 49099392493.

## Important rollout requirements still outstanding

1. The Supabase CLI is not installed in the current working environment, so the migration filename was prepared in the repository's established timestamp convention rather than generated by `supabase migration new`. Before production rollout, regenerate/verify migration ordering with the project CLI and reconcile migration history.
2. Configure a protected scheduled invocation of `process-booking-refunds` (recommended every minute). With Supabase Edge gateway JWT verification enabled, use the service-role JWT; if using `CRON_SECRET` as the bearer token, deploy that function with gateway `verify_jwt=false` while retaining the in-function `isServiceRole` guard. Do not embed a service key or anon key in a SQL migration. The timeout/refund workflow will not run automatically until this scheduler is configured.
3. Add the artist incoming-booking push notification and optional foreground alarm. Do not promise a phone-call-style alert when OS permissions, DND, force-stop or platform policy prevent it.
4. Booking-specific consent evidence and payment-order gating remain separate. The final indemnity/permission-slip wording and policy version require owner/legal approval; do not invent or freeze legal terms.
5. Verify the generated Supabase TypeScript types after the migration is approved/applied and remove the temporary RPC type cast in ArtistDashboard.
6. The expanded ephemeral PostgreSQL workflow passed after the one-hour trigger and missing-payment isolation regressions (run 18: https://github.com/mishaelswork-lab/studio-ink-hub/actions/runs/49103917106). The latest CI run after the Artist Dashboard and reminder-function fixes also passed lint, app/tooling TypeScript, production build, Edge Function type-check and unit tests (run 1238: https://github.com/mishaelswork-lab/studio-ink-hub/actions/runs/49103917032). The reordered CI build-before-Deno step also passed production build, Deno type-check, app/tooling type-check, changed-file lint and unit tests. Remaining pre-release verification: browser role tests and Razorpay sandbox tests. No real charges or refunds are part of this work.

## Safety boundary

Everything in this document is branch-only preparation. No production migration was applied, no Edge Function was deployed, no scheduler or secret was changed, no real Razorpay refund was requested, and no branch was merged.
