# Lovable-to-GitHub Product Parity — 13 Dec 2026

Target: `repair/pr7-premerge-hardening-2026-12-13`
Source: Lovable project `14974305-742c-46c1-884a-ecc456ee5259`, main commit `05eaa6aca8c506900a965b0cf3ccddde2b941cbf`.
This is a selective port plan. Do not merge the divergent histories or apply the Lovable migrations wholesale.

## Newer product work identified in Lovable

| Feature | Lovable source change | GitHub integration decision | Status |
|---|---|---|---|
| Booking input validation | `src/lib/bookingFlow.ts`, `src/test/booking-flow.test.ts`, BookingPage | Preserve valid date/time and required-brief validation, but implement against the live `create_booking_hold` RPC and artist timezone. Add 60-minute end-time calculation and 30-minute artist response lifecycle. Do not copy legacy direct `bookings` insert. | Port required |
| Payment success handling | BookingPage and `isVerifiedPayment` | Keep strict success-only UI behavior; route verification through the existing service-only `finalize_razorpay_payment` RPC. No client-side payment finalization. | Reconcile with existing hardened flow |
| Booking consent / indemnity | TermsOfService section 21 and booking checkbox | Preserve consent-before-payment product requirement. Bind consent to booking, user, immutable policy version/hash and server timestamp; direct client consent insert is insufficient. Legal wording/version requires owner/legal review. | Product requirement retained; secure implementation pending |
| Artist ratings | migration `0007_lock_ratings_and_referral_discounts.sql` | Keep existing booking-bound `reviews` model and moderation. Do not add a second artist rating column/source until aggregation/backfill and moderation design is reconciled. Remove client-forgeable custom-GUC bypass from proposed migration. | Blocked on schema design |
| Referral discounts | migration 0007 and BookingPage referral UI | Do not enable checkout discounts: live Tartspace catalog has no `public.referrals` table. Requires atomic, server-authoritative redemption and discount calculation, self-referral prevention, unique redemption and concurrency tests. | Blocked; keep disabled |
| Reels discovery | `usePublicReels.ts`, `ReelsComingSoon.tsx`, DiscoverPage/Index changes | Use live `reels` rows only when approved and linked artist is active. Database RLS remains the security boundary. Replace demo/mock reel fallback only after integrating existing ReelCard shape and testing anon/customer/owner/other-artist/admin. | Safe candidate; integration pending |
| AI endpoint cleanup | removed `ai-chat` and `tattoo-suggest` | Do not delete endpoints solely because the default app search found no callers. Complete exact-branch, native, scheduled-job, config and deployed-function reference scan first. | Verification required |
| Block-pair lookup hardening | migration `0008_restrict_block_pair_lookup.sql` | Review and selectively port only after checking exact live ACL/function signature and RLS equivalence. Never apply migration journal/snapshot files as a substitute for live-schema migration reconciliation. | Review required |

## Verified incompatibilities / non-portable source behavior

- Lovable BookingPage directly inserts legacy booking fields (`date`, `time`, `style`, `placement`, `size`, `description`, `total_estimate`) that do not exist in the verified live `public.bookings` table.
- The live booking path is `public.create_booking_hold(uuid,timestamptz,timestamptz,text,text,text,text,text)`; retain its authorization, locking, idempotency, availability and overlap checks.
- Lovable writes generic `consent_records` after booking creation and ignores insert errors. This is not booking-bound immutable consent evidence.
- Lovable referral UI queries `public.referrals`, absent from the live Tartspace catalog.
- Live reviews already have a unique booking constraint and pending/approved/rejected moderation; public visibility is approved-only for active artists.
- Live reels RLS restricts public reads to approved reels linked to active artists. Client filters are supplemental only.
- The proposed booking UI's browser Notification API is not a replacement for server-to-device push delivery.

## Required implementation order

1. Add/verify pure booking date/time validation tests and 60-minute interval calculation without hard-coding a timezone if the artist timezone is available.
2. Rework BookingPage to call the live booking-hold RPC; preserve stable idempotency and exact RPC argument contract.
3. Implement append-only booking consent evidence and payment-order gating in a reviewed additive migration; do not deploy it without owner approval.
4. Implement 30-minute post-payment artist response deadline, accept/decline RPCs, atomic timeout/refund workflow and refund reconciliation.
5. Port live approved-reel query and UI, then run the RLS role matrix.
6. Decide rating aggregation and referral launch policy; referral discounts remain off until atomic backend redemption exists.
7. Finish AI function caller/deployment scan before deleting any deployed function.

## Current booking product decision

- Customer selects requested start time; duration is not user-selectable.
- Appointment duration is exactly one hour.
- Artist has 30 minutes after verified cover-charge payment to accept.
- If declined or not accepted before timeout, cancel and refund the full cover charge.
- Keep the existing 15-minute pre-payment slot hold separate from the 30-minute artist response window.
- Artist notification may offer an opt-in persistent foreground alert; never promise bypassing OS notification settings, DND or force-stop.

## Guardrails

- No production migrations, deployments, Razorpay charges/refunds, branch merges or live credential changes.
- No copying of incompatible migrations or direct-client payment/booking writes.
- Reconcile source files against live schema and current native/security branch before each code port.
- Mark CI/device/provider checks only after actually running them.


## Implementation update

- Implemented `buildBookingInterval` with strict date/time validation and a fixed 60-minute interval.
- Updated BookingPage to pass the one-hour UTC interval to the existing `create_booking_hold` RPC. Removed the browser-local notification pretending to notify the artist; server/device push remains a separate pending task.
- Added focused unit tests for India offset conversion, noon/midnight, invalid dates/times and past times.
- Added `usePublicReels` querying approved reels and active-artist rows; database RLS remains authoritative. Discovery now loads this query, shows loading/error/empty states and has no mock reel fallback.
- GitHub content writes verified on the repair branch. No CI workflow run or combined status was reported for these commits; tests/build and browser/RLS role-matrix checks remain NOT TESTED.
- No production database migration, deployment, payment, merge or Lovable edit was performed.


## Booking lifecycle implementation update — 13 Dec 2026

- Added branch-only migration for a 30-minute post-payment artist response deadline, row-locked acceptance/decline/timeout transitions, cancellation reasons and a private refund outbox.
- Added service-role-only refund claim/result RPCs and `process-booking-refunds` Edge Function. Full refund amount comes from the captured cover-charge payment row; Razorpay idempotency key is persisted and reused; refund status is reconciled until provider reports processed.
- Artist Dashboard now shows the response deadline and Accept/Decline actions.
- Added isolated PostgreSQL fixture/assertions and an Actions workflow. Workflow result is pending; no SQL execution against the live project.
- Remaining: configure protected scheduler, artist push/foreground alert, booking-specific immutable consent evidence after legal text approval, regenerate generated types, run CI/browser/Razorpay sandbox checks.
- No production migration, deployment, secret/scheduler change, real refund, merge or charge occurred.
- Detailed implementation and rollout notes: `docs/booking-response-refund-lifecycle.md`.
