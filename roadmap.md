# Roadmap
## Current request
## Booking lifecycle — branch preparation
- [x] Additive 30-minute artist-response deadline, acceptance enforcement, artist decline and timeout transitions prepared in migration.
- [x] Add private refund outbox with one refund per captured cover-charge payment and service-role-only queue RPCs.
- [x] Add Razorpay idempotent full-refund worker and provider-status reconciliation Edge Function.
- [x] Add Artist Dashboard Accept/Decline controls, response-deadline display and accurate timeout messaging.
- [x] Update booking reminders to use canonical `starts_at` timestamps rather than legacy columns.
- [x] Add isolated PostgreSQL fixture, lifecycle regression assertions and CI workflow.
- [x] Run ephemeral PostgreSQL lifecycle workflow successfully (run 18).
- [x] Pass CI after dashboard/reminder fixes: lint, app/tooling type-check, production build, Edge Function type-check and unit tests.
- [ ] Configure protected one-minute scheduler for the refund worker after owner approval; no secret may be embedded in SQL.
- [ ] Add incoming artist push notification and optional foreground alert.
- [ ] Finalize booking-specific consent evidence only after owner/legal-approved indemnity wording and policy version.
- [ ] Regenerate Supabase types, run browser role tests and Razorpay sandbox refund tests.
- [ ] Review and approve production migration/deployment separately. No production changes in this branch-preparation task.

- [x] Tighten featured-artist and media-listing findings — applied 0005_scope_featured_discovery_and_media_listing; fresh quick scan confirms both gone; 131 automated tests passed / four credential-gated payment tests skipped; rollback-only guest/customer/published-artist/pending-artist/admin permission checks passed; real anonymous public storage video playback and signed-in owner listing/upload/upsert/delete passed; fixture cleanup confirmed
- [x] Fresh deep scan completed — two Error and three Warning findings reported outside this request's policy scope; left unchanged. Scan started before edits per scanner requirement; quick scan after migration validates these policy fixes
- [x] Restrict daily designs to published/active content — 0006_design_publication_controls preserves 89 public designs and defaults new imports private; admin controls and audited non-destructive hiding added; 134 tests passed / four skipped, rollback-only role checks passed, guest/customer browser discovery passed, fresh basic scan has no findings; detailed report: docs/design-publication-security.md
- [ ] Verify admin design publishing controls end-to-end in browser — blocked: temporary test-account creation declined; database admin/artist permission checks passed, but no admin browser session was available
- [x] Fix only the five selected security findings — scoped settings/certifications/reviews reads and caller-bound validated telemetry applied; quick scan no longer detects all five; management tool confirmed resolved; three unselected findings left unchanged
- [x] Repair remaining build errors and verify the preview — build OK; desktop and 648px home checked without page errors
- [x] Record owner-confirmed OG rule: first 150 historical artist signups per verified state/UT, ordered by trusted server-written artist application timestamp `artists.created_at` (tie-break `artists.id`); permanent, non-recyclable allocation. Each state/UT receives a distinct friendly, non-political landmark/craft/nature emblem. [x] Draft the 36-state/UT art direction and historical-backfill safeguards in `docs/state-og-badge-art-direction.md`. [ ] Replace the current state-selection-time allocator before any rollout: it does not meet the historical-signup rule. [ ] Inventory trustworthy historical state evidence, design deterministic backfill/re-ranking and run staging tests; no production migration is authorised.
- [x] Replace the hero tagline with “Where art of tattoos gets a start” in defaults and saved settings — saved setting corrected and browser-verified
- [x] Remove exposed demo admin credentials and grant admin access after the support account exists — no demo credentials in admin login; support account email verified
- [x] Verify the owner's newly registered/verified support account, grant admin through existing user_roles management, preserve audit records and verify permissions — exactly one admin role; one protected role-change audit; all four existing moderation audit records preserved; signed-in verify-admin, dashboard and audit reads passed; counter access denied

### Verification limits
- Current discovery security: designs now require published/active visibility; 89 original designs remain public, no test designs/audits left. Browser checks show 30 guest designs / 89 signed-in designs and advancing reel playback without page errors. Artist/admin rules passed rollback-only database role checks; admin controls were not exercised in a signed-in browser because temporary-account creation was declined. Preview build reports build OK; fresh basic scan has no findings, five earlier deep findings remain unchanged. No manual production build, publication or financial operation performed.
- Selected security fixes: 126 tests passed, four credential-gated payment tests skipped; rollback-only guest/customer/pending-artist/published-artist/admin permission tests passed with no sample records remaining. Signed-in Profile → Studios → Artist Profile checked; forged monitoring ownership denied; build OK. Deep penetration testing was not performed.
- 109 automated tests passed; four credential-gated signed-in payment tests skipped, not claimed as passed.
- OG allocation occurs at profile creation with state, or the first state selection for legacy profiles; no historical states guessed and no slots reused. Admin Add Artist and My Profile collect state. Full fresh artist-account creation and concurrent database stress tests were not run in this turn.
- Public desktop/mobile home and signed-out admin denial checked; signed-in support admin dashboard and Add Artist state selection checked without creating an extra account.

## Additional approved requirements — recorded only, implementation on hold
Do not implement these features yet. Finish and verify the build repair, OG allocation and secure admin role work first. Then present an implementation plan for approval covering existing functionality, dependencies, database changes, risks and testing; do not duplicate working features.

- [ ] Review and approve the additional-requirements implementation plan before feature work starts

- [ ] Certificates page accessible to customers and artists through Profile Settings, linking to certification and professional training providers
- [ ] Personalised tattoo aftercare popups and push notifications after completed bookings
- [ ] Backend-stored customer and artist personas for personalised communication and artist discovery recommendations
- [ ] Unified customer-first login screen with an option to switch to artist login
- [ ] Fix all signup and registration issues
- [ ] Artist pricing per square inch (₹/sq.in.) as the primary pricing indicator
- [ ] Two-way booking ratings with strict role-based visibility
- [ ] Mandatory in-app booking fee before booking confirmation
- [ ] Remaining balance payable directly to the artist or through verified in-app payment
- [ ] Up to 10% discount for eligible verified in-app QR/UPI payments
- [ ] Artist earnings dashboard, withdrawal requests and bi-weekly payout processing

### Required safeguards for later implementation
- Preserve existing Razorpay safeguards; never trust frontend payment status or discount calculations.
- Maintain a server-authoritative earnings ledger; separate direct artist payments from platform-collected payments.
- Preserve RLS and user privacy; use additive, reversible database migrations.
- Do not deploy or perform live financial operations without explicit approval.
- Clarify discount eligibility/funding, rating visibility, payout calendar and provider capabilities in the plan before implementing financial changes.

## Launch readiness (going public)
- [x] A1. Verify legal routes render publicly: /privacy, /terms, /grievance (all render, no page errors)
- [ ] A2. Publish the app (needs Mishael's go-ahead)
- [ ] A3. Connect real Tart domain (blocked: needs Mishael's domain / DNS)

## Payments
- [x] B1. Payment hardening done: server-side pricing verified live (client amount ignored, ₹199 order enforced); test-mode keys present. Remaining: Mishael switches to live Razorpay keys + one real transaction
- [x] B2. iOS gating re-verified: membership banner + boost card hidden via canSellDigitalGoods()
- [x] B3. Server-side pricing now authoritative (RBI-friendly: no client-chosen amounts)

## End-to-end flows
- [x] C1. Artist approval rules regression-tested (103-assertion suite green)
- [ ] C2. Browser regression: non-artist cannot enter artist/admin tools
- [ ] C3. Browser regression: chat delivery + read receipts
- [ ] C4. Browser regression: report/block dialog on discover + consultation chat

## Security & reliability
- [x] D1. Deep security scan run — 13 findings; 6 errors + 4 warns FIXED (payments, chat links, push, AI prompt, rate-limit DoS); findings marked in Security view
- [x] D2. RLS suite: 103/103 passed (+4 new signed-in tamper tests, run when TEST_USER creds set)
- [x] D3. Error monitoring: runtime errors captured into perf telemetry; review via admin metrics
- [x] D4. Backup/export + rollback guidance documented (Tart_Daily_Operations_Guide.md §5)

## Operations
- [x] E1. Daily admin routine documented (Tart_Daily_Operations_Guide.md §1)
- [x] E2. Support inbox process documented (§2)
- [ ] E3. Backup admin account created (blocked: needs Mishael to create it — §4)

## Launch content
- [x] F1. Content counts checked: 1 approved artist, 89 curated designs, 0 approved reels — artist/reel seeding needed before launch
- [ ] F1b. Seed more approved artists + first approved reels (needs real artists from Mishael)
- [x] F2. Onboarding guide exists (Tart_Artist_Onboarding_Guide.md); ops guide covers customer side

## G. Native app release — Android + iOS (approved direction: build in parallel)
- [x] G0. Audit existing project: Vite/React app has no Capacitor dependencies/config or native Android/iOS projects; BrowserRouter and web push need native-specific handling; current native payment behavior is not yet verified
- [x] G0a. Record additive Capacitor implementation plan in `docs/native-app-implementation-plan.md`
- [x] G1. Reconcile source: native branch is based on the active launch-fix work; the only newer Lovable main commit changed tracked `.env`, which remains intentionally excluded in favour of `.env.example` and build-time environment variables
- [x] G2. Verify runtime Supabase URL matches approved Tartspace project `ufvabnxcpxhusbdgunmb`; Lovable Preview Network request returned HTTP 200 from the approved project
- [x] G3. Add Capacitor 8.6.3 dependencies/config/scripts, synchronize Bun/npm lockfiles, and pass web build/unit-test checks in GitHub Actions
- [x] G4a. Generate and commit Android/iOS project scaffolds; configure app identity `com.tart` and register OAuth callback deep links
- [ ] G4b. Configure signing and store identifiers outside Git (requires owner developer accounts/credentials)
- [x] G5a. Audit web/native push split and record required Firebase/APNs, token-RLS, scheduler and idempotency work in docs/native-push-readiness-2026-12-13.md.
- [ ] G5. Native OAuth callback implementation is committed; finish provider/device verification, native push registration, permissions, keyboard/status bar and lifecycle behavior. Web push is implemented but actual delivery is not verified; native push is not implemented.
- [ ] G6. Re-verify App Store / Play policies, Apple sign-in, account deletion, UGC moderation, privacy disclosures and digital-goods purchase restrictions
- [ ] G7. Run physical-device QA for Android and iOS, including payment sandbox, chat, uploads, push, account deletion and role boundaries
- [ ] G8. Prepare store listings, screenshots, age ratings, privacy declarations and release tracks; submit only after explicit owner approval


## Free verification checkpoint — 9 Dec 2026

- [x] Android debug APK build passed on macOS GitHub Actions runner.
- [x] iOS Simulator build passed on macOS GitHub Actions runner.
- [x] Native `com.tart://auth/callback` registration assertions passed for Android and iOS.
- [x] Web production build, app/tooling TypeScript checks, changed-file lint, Deno Edge Function type-check (including account deletion), and unit tests passed in the quality job. The current unit run reports 7 passed and 139 environment-gated tests skipped.
- [x] Isolated PostgreSQL 17 test applied the account-reference/message-evidence migration and passed evidence capture, SHA-256/reference preservation, admin-only audited evidence read, non-admin denial, account-deletion preparation, and evidence/reference survival after simulated Auth deletion.
- [ ] Full historical migration replay remains blocked: an older checked-in migration references `public.portfolio_items` without creating it. The hosted Tartspace schema contains this table, but the repository's migration history is not a complete fresh-install baseline. The new migration was tested directly against an isolated fixture instead.
- [ ] Physical-device testing, OAuth provider validation, actual push delivery, and production migration deployment remain outstanding. No production database changes were made.
- [ ] The Razorpay booking-capture migration remains untested against a disposable full schema and unapplied to production.


## Security and payment hardening checkpoint — 9 Dec 2026

- [x] Live Tartspace SECURITY DEFINER ACL and function definitions inspected read-only; all 13 authenticated-callable functions have pinned search_path and no PUBLIC/anon execute grants in the inspected live ACL.
- [x] Caller audit recorded in docs/security-definer-audit-2026-12-09.md. Direct frontend callers found for AdminPanel, ArtistDashboard, ArtistProfileEditor and BookingPage. has_role is used by database policies/triggers.
- [x] Added explicit PUBLIC/anon revokes while retaining authenticated/service_role execution for the 13 functions.
- [x] Added admin self-review and self-reel-moderation denial to the staged migration.
- [x] Customer/artist/admin isolated permission regression tests passed for admin_review_artist, admin_review_reel, admin_write_audit, has_role and toggle_artist_block.
- [x] Expanded ACL test verified PUBLIC/anon denied and authenticated/service_role retained for all 13 SECURITY DEFINER signatures (run 48251919669).
- [x] Added restrictive deny-client RLS policies for artist_leads, availability_exceptions, instagram_connections and instagram_oauth_states; isolated PostgreSQL 17 regression test passed.
- [x] Razorpay isolated capture migration tests passed for expiry, overlap, rollback, idempotency and entitlements.
- [x] Razorpay concurrent booking-conflict and duplicate-callback tests passed.
- [x] Razorpay HMAC helper unit tests and Edge Function type-check passed in run 48251476021.
- [ ] Razorpay live provider sandbox transaction and real customer/artist/admin browser permission tests require owner test accounts/credentials.
- [x] Prepared scripts/preflight-security-payment-migrations.sql, scripts/verify-security-payment-migrations.sql and docs/production-security-payment-migration-package.md for owner review.
- [ ] Production migration/deployment remains NOT approved and NOT applied.


## Lovable product parity — 13 Dec 2026
- [x] Inventory Lovable's newer booking validation, payment-success guard, booking consent/indemnity, rating/referral, Reels and AI endpoint cleanup changes against the current repair branch and live Tartspace schema.
- [x] Record selective port decisions and incompatibilities in `docs/lovable-product-parity-2026-12-13.md`.
- [x] Port booking validation and one-hour interval calculation through the existing `create_booking_hold` RPC; do not copy Lovable's legacy direct booking insert. Added `src/lib/bookingFlow.ts` and focused tests; CI execution pending.
- [ ] Implement booking-bound append-only consent evidence and consent-before-payment gating after legal policy text/version approval.
- [x] Implement the 30-minute artist response/decline/timeout/full-refund lifecycle on the repair branch; isolated PostgreSQL 17 regression workflow passed. Production migration, Edge Function deployment and scheduler remain unapproved/unconfigured.
- [x] Integrate approved Reels into discovery using the existing active-artist and approved-reel RLS contract; no mock fallback is used. Role-matrix and browser verification pending.
- [ ] Reconcile rating aggregation and referral schema; keep referral discount disabled until atomic server-side redemption is ready.
- [ ] Complete exact-branch/native/deployed caller scan before removing AI Edge Functions.


## Live security / operational audit — 13 Dec 2026
- [x] Read-only live audit of booking, conversation, message, report, block, review, reel, profile and storage RLS policies.
- [x] Verify live account-deletion deployment and database migration state; record mismatch and safe rollout order.
- [x] Identify report INSERT column-grant issue: authenticated can currently populate moderator-only `admin_notes` and `reviewed_at` fields despite pending-report RLS check.
- [x] Document reminder idempotency design and explain why external push delivery cannot guarantee exactly-once after ambiguous crashes.
- [ ] Generate reminder delivery migration using `supabase migration new` once CLI is available; add claim/lease RPC and concurrency/retry tests.
- [x] Add report-column privilege hardening migration and isolated PostgreSQL regression fixture/workflow; workflow passed on repair branch (run 49128936654). Production migration remains unapplied.
- [ ] Reconcile and explicitly approve production migration for durable user references/message evidence before deploying `delete-account`.
- [ ] Deploy and test `delete-account` only after the required database schema is live; keep support email route until then.
- [ ] Configure reminder scheduler only after ledger migration, Edge Function and tests are complete.

Detailed findings: `docs/live-security-and-reminder-idempotency-audit-2026-12-13.md`.

- [x] Make account deletion fail safely to the verified support-email request path while the live `delete-account` function and evidence-retention schema are absent; remove unsupported claims from the in-app delete action.
- [x] Remove unverified message-report evidence-retention and 24-hour review promises from report UI until the required database migration and moderation operations are deployed.
- [x] Complete CI regression checks for the account-deletion support-email and report-dialog safety fallbacks; account-evidence workflow passed (run 49128936641).


## Checkout retry safety — 13 Dec 2026
- [x] Keep the booking submit lock active while the Razorpay checkout modal is open; release it on dismissal or pre-payment setup failure rather than immediately after `open()` returns.
- [x] Catch payment-verification invocation failures and prevent another checkout attempt in the current page session when payment outcome is uncertain; direct the customer to support instead of risking an accidental duplicate payment.
- [x] Fix Razorpay order persistence/recovery on repair branch without schema changes: deterministic payment-attempt UUID, payment row inserted before provider call, unique stable receipt, provider receipt lookup/recovery, strict order attribution, and same-intent retries for booking/membership/boost callers. See `docs/live-security-and-reminder-idempotency-audit-2026-12-13.md`.
- [ ] Re-run CI on this branch and browser-test checkout open, dismiss, captured-payment verification success, verification rejection and network failure. GitHub Actions did not return runs for the connector-created commits, so these changes are not yet CI-verified.


## Auth context type hardening — 13 Dec 2026
- [x] Replace untyped `any` artist-profile and role state in AuthContext with generated Supabase `artists.Row` and `app_role` types; runtime behavior and role-fetch authority are unchanged.
- [ ] Verify app/tooling TypeScript and changed-file lint in GitHub Actions. The GitHub connector returned no workflow runs for commits created during this session; do not treat this change as tested.


## CI verification — repair branch, 13 Dec 2026
- [x] Account deletion/message-evidence migration isolated PostgreSQL workflow passed (run 49128936641).
- [x] Content-report INSERT-column grants isolated PostgreSQL workflow passed (run 49128936654).
- [x] Booking response/refund lifecycle isolated PostgreSQL workflow passed (run 49128936820).
- [x] Main CI quality job passed (run 49128936706); npm-lockfile-sync was skipped.
- [ ] Repeat full migration-history replay and hosted-schema reconciliation; the isolated account-evidence fixture does not prove full historical migration chain compatibility.
- [ ] Apply no production migrations until owner explicitly approves the reviewed migration package.


## Razorpay order recovery — 13 Dec 2026
- [x] Verify live payments schema supports pre-provider attempt persistence: UUID primary key, nullable unique provider_order_id, JSONB metadata.
- [x] Implement deterministic per-user/payment-intent payment row before Razorpay Orders API request.
- [x] Add stable unique provider receipt and recovery lookup by receipt before any new provider order.
- [x] Validate recovered provider order receipt, amount, currency, user, payment attempt and payment type before linking.
- [x] Persist client retry identity for membership and featured boosts; cover-charge uses booking-specific stable intent key and retains the hold across same-page retries.
- [x] Add Deno unit tests for deterministic IDs, receipt constraints and provider order mismatch rejection.
- [x] CI run 49131577141 passed: changed-file lint, app/tooling TypeScript, production build, Deno helper tests, Edge Function type-check and app unit tests.
- [ ] Razorpay sandbox fault-injection tests and provider race/delayed-lookup tests.
- [ ] Deploy Edge Function and matching client together after explicit owner approval; no production deployment performed.


## Explicit launch checklist — owner requirements (16 Dec 2026)

These are launch gates, not claims of completion. Keep each item open until its acceptance criteria are verified against the release candidate and the live Tartspace project.

### Artist supply and trust
- [ ] **Artist onboarding:** verify the complete artist journey, including application, admin approval, identity/credential verification, portfolio submission and moderation; recruit and approve the first 30–50 artists in the selected launch city before customer acquisition.
- [ ] **OG badges:** verify that the first 150 artist signups in each Indian state receive permanent OG status through an atomic, database-enforced allocation. Confirm concurrency safety, state isolation, immutability and that deletion never releases a slot. Branch implementation and isolated PostgreSQL tests pass; live Tartspace schema does not yet contain the OG columns, counter or allocator.

### Customer experience and safety
- [ ] **Data Saver:** provide a control in Profile/Settings that reduces autoplay and heavy media/assets; verify the setting persists and is respected across discovery, reels and other media surfaces.
- [ ] **Blocking and reporting:** verify customer safety end-to-end, including block enforcement across discovery/chat/booking, report submission, authorised moderation access, moderator-only fields/actions, and evidence retention with appropriate access controls and auditability. Do not claim evidence is retained until the required live schema and workflow are deployed and tested.

### Legal, payments and operations
- [ ] **Legal and payment operations:** obtain qualified review and verify applicable marketplace/payment compliance; document and test artist settlement/reconciliation, refunds, chargebacks/disputes, cancellation handling, grievance intake/escalation and required customer/artist disclosures. Do not enable live platform-collected procedure payments or make financial changes without explicit owner approval.

### Native release and measurement
- [ ] **Native release requirements:** complete Android and iOS privacy disclosures, permission rationale/runtime handling, account deletion and evidence-retention flow, signing/provisioning, store metadata and Play Store/App Store policy compliance; verify on physical devices before submission.
- [ ] **Analytics:** implement and validate a privacy-conscious, server-authoritative north-star metric: **paid bookings accepted by artists each month**. Define the event/state transition precisely, deduplicate retries, exclude unpaid/cancelled/refunded bookings as appropriate, and expose a trustworthy monthly dashboard for operations.



## Prioritised launch work — 16 Dec 2026

### P1 — Blocking and reporting
- [x] Fix Discover design-report submission to omit the client-supplied `status` field; the content-report hardening migration grants INSERT only on reporter/content/reason/details columns, so the old payload was rejected by least-privilege grants.
- [x] Isolated content-report grants workflow passed after the fix (run 49737845113); this validates database column grants, not the frontend report journey. [ ] Run full app CI and browser role tests.
- [ ] Verify blocking across discovery, conversations, messages and booking entry points; verify reports reach only authorised moderators.
- [ ] Preserve reported-message evidence only after the live evidence-retention migration and authorised-read workflow are deployed and verified.

### P1 — Data Saver
- [x] Confirm Profile exposes a persisted Data Saver toggle and ReelCard disables automatic playback and uses `preload="none"` while enabled.
- [ ] Complete coverage for heavy design/portfolio media. Current Profile copy says designs load in lightweight sizes, but the inspected Discover design cards still request the original `image_url`; do not claim this part is complete until a safe thumbnail/transformation path is established.
- [ ] Add tests for persistence, autoplay suppression, and media-source selection; verify on mobile layouts.

### P1 — Analytics
- [ ] Define a server-authoritative monthly metric from the canonical paid-booking acceptance transition. Do not infer it from client analytics or frontend state; first reconcile the live booking/payment schema and the accepted/refunded state transitions.
- [ ] Add deduplication, timezone/month-boundary rules, privacy-conscious aggregation and an admin-only dashboard after schema reconciliation and tests.



### Verification update — 16 Dec 2026
- [x] Data Saver: saved-reel video elements now use `preload="none"` when enabled; Profile copy no longer claims design images are already lightweight.
- [x] CI on commit `c8bea7e`: ArtSpace CI, booking lifecycle tests and content-report column-grant tests all passed (runs 49738170320, 49738170255 and 49738170271).
- [x] Blocking UI copy corrected: it no longer promises that blocking hides all content; it accurately states that messaging is disabled for the conversation.
- [ ] Blocking still needs discovery/feed suppression and a verified server-side enforcement design. The current block hook records a user block, but public design/reel discovery queries do not yet filter blocked artists. Do not treat the full block requirement as complete.
- [ ] Data Saver still lacks a proven lightweight design-image transformation path. Existing original image URLs must not be rewritten blindly because images may be externally hosted and Supabase image transformations may not be enabled for every source.


## Live Tartspace verification — 16 Dec 2026 (read-only)

Target verified: Supabase project `ufvabnxcpxhusbdgunmb` (Tartspace). No live changes were made.

- [x] **OG allocation migration passed isolated PostgreSQL 17 tests** (run 49738844174): rank 1/150/151 boundary, independent state counters, tamper resistance, state immutability and deletion not releasing slots. **OG badges are still not live yet.** Live `public.artists` has neither `state` nor `og_state_rank`; live migration history ends at `20261205120719`, before the branch OG migration `20261205170000_artist_state_og_allocation_and_resubmit.sql`. The database allocator, state setter and counter table are absent. Do not describe OG allocation as deployed.
- [ ] **Artist onboarding is blocked by missing production functions.** Live Edge Functions currently include only `create-razorpay-order` and `verify-razorpay-payment`. The branch UI calls `admin-add-artist` and `admin-artist-review-media`, neither of which is deployed. The Admin Panel explicitly cannot load artist review media without the latter, so it cannot complete its intended review journey.
- [ ] **Portfolio moderation is not live.** Live `portfolio_items` lacks `moderation_status`; public function `admin_review_portfolio_item` is absent; the corresponding branch migration `20261205200000_admin_portfolio_item_moderation.sql` is unapplied. The active-artist portfolio moderation UI therefore cannot complete against production.
- [ ] **Artist state selection is not live.** The profile editor calls `artist_set_state` for artists whose state is unset, but that RPC is absent in the live database. The branch migration that provides it is not applied.
- [x] **Base artist approval RPC exists live.** `admin_review_artist(uuid,text,text)` is present, but this alone is insufficient without review-media access and the required portfolio moderation/state schema.

Owner approval is required before applying the missing production migrations or deploying the missing Edge Functions. Prepare and test them in isolation first; do not bypass the missing server-side controls with frontend-only workarounds.


### Analytics metric definition — live schema review
- [ ] Count one unique booking when `bookings.status = 'confirmed'` and `cover_charge_paid = true`; the database's `artist_confirm_booking` RPC currently transitions a paid pending booking to `confirmed`.
- [ ] **Do not group by `bookings.created_at`**: it records booking creation, not artist acceptance. Live `bookings` has no `accepted_at`/response timestamp, and the current confirmation RPC does not write one.
- [ ] Add an additive, server-written acceptance timestamp (or append-only booking event) in the same transaction as the confirmed transition; use the event timestamp for calendar-month aggregation and booking ID for deduplication.
- [ ] Exclude cancelled/expired/unpaid bookings; define refund treatment explicitly (report gross accepted bookings and refunded accepted bookings separately rather than silently rewriting history).
- [ ] Keep the dashboard aggregate-only and admin-restricted; do not send customer or artist identifiers to third-party analytics.
- [ ] Implementation is blocked on the already-recorded booking/payment backend reconciliation and explicit production-change approval.


### Additional live artist-approval control gap
- [ ] The live `admin_review_artist` RPC checks only `count(*)` of portfolio rows before approval. It does not enforce two distinct image URLs/types. The branch migration `20261205174000_require_distinct_artist_approval_photos.sql` tightens this, but it is not in live migration history. Keep approval blocked from launch until this migration is reviewed, tested and explicitly approved for production.

- [x] Added isolated OG migration fixture and CI workflow; initial run exposed missing synthetic auth users in the fixture, corrected, and the rerun passed. The test is rollback-only and does not touch Tartspace production.

- [x] Added isolated PostgreSQL tests for artist approval and active-artist portfolio moderation; run 49739107205 passed distinct-photo approval, rejection reasons, verified timestamp, unavailable-by-default, admin-only moderation and audit records.
- [x] Full ArtSpace CI passed on the same code head (run 49739106981); OG allocation (49739107024), content-report grants (49739107119) and booking lifecycle (49739107013) also passed.


### Latest verification — 16 Dec 2026
- [x] Remove the Admin Panel's broken "View preserved chat evidence" control and false 24-hour report SLA; live Tartspace has no `admin_get_message_report_evidence` RPC or message-evidence table. Admin UI now states the limitation accurately.
- [x] Verify live `content_reports` RLS: reporters can read their own reports; authorised admins can read/update the queue; INSERT policy requires caller ownership and pending state. The separate column-grant workflow also passed (run 49739504743).
- [x] Re-run ArtSpace CI after the Admin Panel safety-copy change (run 49739505118); isolated artist approval/portfolio moderation tests passed (49739505098), OG allocation tests passed (49739505092), and booking lifecycle tests passed (49739505151).
- [x] Disable Android app data backup in `AndroidManifest.xml` to avoid backing up local app data by default.
- [ ] Native Android debug/iOS simulator build after the manifest change: workflow run 49739505105 is queued; do not claim it passed until completed.
- [ ] Native privacy manifest audit remains open: no `PrivacyInfo.xcprivacy` file is present in the repository; verify required-reason API declarations against the exact Capacitor/plugin versions before store submission.
- [ ] Review actual runtime permission needs and purpose strings before adding any camera, photo, microphone or notification permissions. Current Android manifest declares INTERNET only; do not request permissions the app does not use.


### Artist onboarding / OG rollout package — prepared, not deployed
- [x] Prepared a production-readiness review package at `docs/artist-onboarding-og-production-readiness-2026-12-16.md`.
- [x] Re-verified live schema mismatch: artist state/rank columns, OG counter, state/resubmit RPCs and portfolio moderation schema/RPC are absent; both required artist admin Edge Functions are undeployed.
- [x] Confirmed base `artists` columns used by Add Artist exist, but `state` must be added before that function can work.
- [ ] Migration-history reconciliation is mandatory: live history is behind multiple repository migrations, including unrelated booking, payment/refund, account-evidence and security changes. Do not use production `db push` until the entire pending sequence is rehearsed and reviewed.
- [ ] Owner decision required: does OG mean first 150 historical artist signups by state, or first 150 artists who select/verify a state after rollout? Existing artists with no state currently receive rank at first state selection, not historical signup order.
- [ ] Native Android/iOS build run 49739505105 remains queued; no build result to report yet.
