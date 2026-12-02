# Additional approved product requirements — implementation plan

## Status and approval boundary
The previous build repair, permanent state-based OG allocator, saved tagline correction and secure support-account admin grant are complete. The signed-in support account passed server admin verification and can view the dashboard and existing audit records. OG allocation passed rollback-only database boundary/tamper tests. 109 automated tests passed; four credential-gated payment tests were skipped. No app was published, function deployed or live financial transaction performed.

The additional requirements are recorded in the roadmap only. This plan proposes implementation; approval of product requirements has not yet authorised feature development or deployment. Implement in small stages after plan approval, with separate approval before deployment or live financial operations.

## Reuse existing functionality
- Reuse Profile Settings, artist certification records, booking notifications and push subscriptions; do not create competing settings or messaging systems.
- Keep customer login and artist login logic, guarded OTP/password checks, role management and artist approval rules; consolidate presentation only after verifying signup paths.
- Extend the existing Razorpay order/verification functions, booking cover-charge records and platform settings; do not build a parallel checkout.
- Reuse artist booking/earnings presentation where valid, but never treat a sum of booking estimates as a spendable balance.
- Preserve existing OG allocation, two-photo approval, data saver, audit logs and private customer information.

## Delivery sequence

### 1. Registration baseline and customer-first login
- Reproduce customer email registration/confirmation, password and phone OTP login, Google/Apple artist returns, existing-account linking and admin-created artist login.
- Fix confirmed issues individually. Build one customer-first login screen with an explicit switch to artist login, retaining role checks and customer/admin separation.
- Keep artist applications pending until approved; never derive admin rights from signup metadata. Do not auto-confirm new customer accounts or remove anti-spam controls.
- Dependencies: hosted provider/phone configuration and real confirmation delivery. Complete this before persona onboarding.

### 2. Certificates, personas and ₹/sq.in. pricing
- Add a Certificates page from customer and artist Profile Settings with vetted outbound certification/training links. Reuse existing artist certificate uploads/verification rather than duplicating them.
- Store optional customer and artist personas privately, with clear consent, editable preferences and deletion support. Use explicit style/location/service preferences for recommendations and communication; avoid inferred sensitive traits or public persona exposure.
- Add a rate per square inch as the primary artist pricing signal in editing, discovery and booking. Preserve legacy hourly rates until artists supply an explicit new rate; do not invent conversions.
- Snapshot agreed area, rate and estimate per booking so later rate changes do not alter an existing agreement.
- Dependencies: owner-approved training links, persona fields and rate validation bounds; treatment of piercing/fixed-price work and artist migration.

### 3. Booking completion, two-way ratings and aftercare
- Establish a verified completion event for completed bookings. Schedule personalised aftercare popups and opted-in push messages from that event, not client-controlled booking flags.
- Reuse notification delivery and record delivery/dismissal state; deduplicate jobs and suppress notifications for cancelled bookings or deleted accounts. Keep medical details out of lock-screen notifications.
- Allow each participating customer and artist one rating per completed booking. Enforce direction, participant ownership and visibility on the server; publish only specifically approved customer-to-artist data, never customer reputation by default.
- Dependencies: who can confirm completion, aftercare templates/timing reviewed by a qualified professional, and the exact rating visibility policy. Artist-to-customer ratings remain private until that policy is agreed.

### 4. Mandatory booking fee and remaining-balance choices
- Require a backend-verified captured booking fee before confirmation. Preserve artist acceptance as a separate condition if required by the existing booking lifecycle.
- Permit the remaining balance either directly to the artist or through a verified in-app payment. Record direct payments separately; they must never increase platform-held funds or withdrawable balance.
- Extend server order creation and gateway reconciliation, preserving ownership, currency/amount checks, signature verification, pending-order linkage and entitlement safeguards.
- Apply up to 10% discount only when gateway evidence confirms an eligible in-app QR/UPI method and server policy approves it. No screenshot, QR scan or frontend success flag counts as payment verification.
- Resolve how a method-specific discount works when payment method is unknown at order creation; require provider-supported method restriction or a verified adjustment/refund design before enabling it.
- Dependencies: eligible methods/customer rules, discount funding/caps, booking-fee discount eligibility, refund/cancellation policy and provider QR/UPI capabilities. No flat 10% promise or client calculation.

### 5. Earnings ledger, withdrawals and payouts
- Introduce a server-authoritative append-only ledger in integer minor units, tied to verified collections, fees, discounts, refunds, disputes, reserves and payouts.
- Keep direct artist settlements outside platform-collected available balances. Separate collected, pending, available, reserved and paid-out amounts.
- Extend the artist earnings dashboard with balances and statement history. Withdrawal requests reserve funds atomically and cannot exceed eligible available balance.
- Plan bi-weekly processing only after agreeing whether this means every two weeks or twice weekly, the time zone/cutoff, minimums and failed-payment handling.
- Implement provider sandbox reconciliation first, with payout idempotency, request approval, retries and audit records. Do not store raw bank credentials in browser data or assume ordinary Razorpay Checkout permits marketplace payouts.
- Dependencies: payout/marketplace product approval, artist KYC, settlement ownership, tax/compliance review, reserve/refund policy and the payout calendar.

## Technical details: proposed additive database changes
Confirm the current schema immediately before each migration; use the existing database client and migration tool.

| Area | Proposed extension | Access and integrity |
|---|---|---|
| Certificates | Optional training-link catalogue only if links must be admin-managed; reuse `artist_certifications` | Safe public training links; certificate ownership/admin verification preserved |
| Personas | Private persona/preferences and consent version records keyed by user ID | Owner-only reads/edits; minimal audited administrative access; account deletion coverage |
| Pricing | Nullable per-square-inch artist rate and booking quote snapshot fields | Artist edits own rates; backend validates snapshots; historical hourly fields retained |
| Completion/ratings | Completion metadata and directed booking-rating records with unique booking/rater key | Participant checks, completed-booking requirement, explicit direction-specific RLS/read projections |
| Aftercare | Booking aftercare schedule and notification outbox/delivery records | Participants only; idempotent completion scheduling; trusted workers send messages |
| Payments | Add payment channel/purpose, verified method, settlement classification and immutable server discount snapshot | Service-controlled writes; retain gateway IDs and existing checks; direct payments never classified as held funds |
| Earnings | Ledger transactions/entries, withdrawal requests, payout batches/items and provider-event deduplication | No client ledger writes; artists see only own safe statement/balances; audited admin processing |

Every new public table requires explicit grants followed by RLS policies in the same migration. Use plain user UUIDs or existing profile references, never new foreign keys to managed auth users. Use triggers for time-dependent validation. Backfill only verified data, leave uncertain historical balances unallocated for reconciliation. Migrations remain additive; disabling features and adding compensating migrations/ledger entries is the rollback path, not deleting history.

## Risks and release gates
- Payment method/discount mismatch, repeated callbacks, race conditions, fake success responses and refunds after withdrawal can create financial loss; reconciliation and atomic reservation are mandatory.
- Marketplace settlement/payout support, KYC and compliance are external dependencies, not assumed features of an existing payment account.
- Ratings and persona recommendations can leak private information; test both direct database access and UI read paths.
- Aftercare is guidance, not diagnosis; require approved content and conservative escalation wording.
- Existing registration problems must be reproduced before changing logic; consolidation must not break artist OAuth or erase unsaved profile edits.
- No production deploy, publish, live charge, refund or payout without separate explicit approval.

## Testing and acceptance requirements
- Signup/login browser matrix across customer, artist and admin, new/existing accounts, confirmed/unconfirmed email, invalid/expired OTP and OAuth cancellation; desktop/mobile and rate-limit checks.
- Concrete business-rule tests for new rate bounds, one rating per side, completed-booking eligibility, visibility, required fee, discount cap/eligibility and withdrawal limits; preserve existing OG/publication tests.
- RLS/tamper tests for persona reads, opposite-role ratings, booking confirmation without captured fee, fabricated payment method/discount and client ledger edits.
- Gateway sandbox end-to-end payment verification, duplicate/out-of-order callbacks, failed/cancelled payments, refund/dispute reconciliation and direct-payment exclusion.
- Ledger balancing, concurrency, reservation/double-withdrawal prevention, negative-balance avoidance, payout retries and batch-calendar/time-zone boundaries.
- Notification scheduling/deduplication, cancellation/account-deletion suppression, opt-out and failed push delivery.
- Browser checks must confirm completed flows read back through the signed-in UI; missing provider access or skipped tests are reported as blockers, not passes.
- Review automatic build diagnostics after each stage and run only relevant tests to limit credits. Finish each stage before starting the next.