# Roadmap
## Verified against live Tartspace — 5 Dec 2026

- Target project: `ufvabnxcpxhusbdgunmb` (Tartspace).
- Canonical artist schema uses `artists.status` and separate `portfolio_items`; it does not currently contain `application_status`, `portfolio_images`, `state`, or `og_state_rank`.
- The live design table is `public.designs` with `is_public`; `daily_designs` does not exist. The Drizzle migrations 0003–0006 must not be applied blindly: several target legacy tables/columns and policy names that do not match this database.
- Live pricing rows are ₹49 booking cover, ₹399 lifetime membership, 10% member cover discount, and ₹499 featured boost for 30 days. The stored `membership_terms` text still mentions ₹395; a corrective migration is prepared.
- Removed tracked `.env` containing credentials for a different Supabase project; added `.env.example`, ignored local environment files, corrected project references, and removed an unapplied legacy migration that targeted the wrong project and `daily_designs` schema. Performance checks now require environment-provided credentials.\n- Two Edge Functions are active: `create-razorpay-order` and `verify-razorpay-payment`. The artist discovery/media and admin review functions in this branch are not deployed.
- Private portfolio buckets are `portfolio-private` and `portfolio-reels`. The public/authenticated roles can currently read `portfolio_items.media_url`; a revocation migration is prepared but must only be applied after the owner/admin/public signed-media functions are deployed.
- Additive migrations for portfolio minimum enforcement, private path protection, OG state allocation, membership terms, and canonical design visibility RPCs were syntax-checked inside a transaction and rolled back. No new production migration was applied in this turn.
- `package-lock.json` was regenerated from the merged `main` package manifest. CI now passes dependency installation, lint (159 warnings, zero errors), unit tests (7 passed; 120 Supabase integration tests skipped without disposable credentials), and production build. A Deno type-check step for security-critical Edge Functions has been added and is pending its first run.
- PR #3 is the reconciled draft based on latest `main` (0 commits behind). PR #2 was closed without merging. Do not merge or deploy yet.

## Current request
- [ ] Reconcile featured-artist and media-listing controls with the canonical live schema; the Drizzle 0005 migration targets legacy columns/bucket names and is not applied to Tartspace.
- [x] Fresh deep scan completed — two Error and three Warning findings reported outside this request's policy scope; left unchanged. Scan started before edits per scanner requirement; quick scan after migration validates these policy fixes
- [ ] Finish design visibility controls against the live `designs.is_public` table using the new admin-only RPC migration; the older `daily_designs` migration is not compatible with Tartspace.
- [ ] Verify admin design publishing controls end-to-end in browser — blocked: temporary test-account creation declined; database admin/artist permission checks passed, but no admin browser session was available
- [x] Fix only the five selected security findings — scoped settings/certifications/reviews reads and caller-bound validated telemetry applied; quick scan no longer detects all five; management tool confirmed resolved; three unselected findings left unchanged
- [ ] Repair and verify the current Git branch build; previous CI failed during `npm ci` before lint/tests/build. Lockfile regenerated; rerun still pending.
- [ ] OG allocation for the first 150 artists per Indian state is implemented in branch code and an additive Supabase migration, but the live database currently lacks the state/rank columns and counter table; apply and concurrency-test before calling this complete.
- [ ] Confirm the saved live tagline matches “Where art of tattoos gets a start”; Git fallback default is corrected.
- [x] Remove exposed demo admin credentials and grant admin access after the support account exists — no demo credentials in admin login; support account email verified
- [x] Verify the owner's newly registered/verified support account, grant admin through existing user_roles management, preserve audit records and verify permissions — exactly one admin role; one protected role-change audit; all four existing moderation audit records preserved; signed-in verify-admin, dashboard and audit reads passed; counter access denied

### Verification limits
- Current discovery security: designs now require published/active visibility; 89 original designs remain public, no test designs/audits left. Browser checks show 30 guest designs / 89 signed-in designs and advancing reel playback without page errors. Artist/admin rules passed rollback-only database role checks; admin controls were not exercised in a signed-in browser because temporary-account creation was declined. Preview build reports build OK; fresh basic scan has no findings, five earlier deep findings remain unchanged. No manual production build, publication or financial operation performed.
- Selected security fixes: 126 tests passed, four credential-gated payment tests skipped; rollback-only guest/customer/pending-artist/published-artist/admin permission tests passed with no sample records remaining. Signed-in Profile → Studios → Artist Profile checked; forged monitoring ownership denied; build OK. Deep penetration testing was not performed.
- 109 automated tests passed; four credential-gated signed-in payment tests skipped, not claimed as passed.
- OG state selection is wired in the branch for Admin Add Artist and My Profile. Allocation is not live yet; no historical states have been guessed and no slots have been allocated in this turn. Full fresh artist-account creation and concurrent database stress tests remain required.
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
- [ ] B1. Server-side Razorpay order/finalization code is present in Git; live prices verified as ₹49 cover, ₹399 lifetime membership, and ₹499/30-day featured boost. Sandbox scenarios are not yet verified. No real transaction without explicit approval.
- [x] B2. iOS gating re-verified: membership banner + boost card hidden via canSellDigitalGoods()
- [x] B3. Server-side pricing now authoritative (RBI-friendly: no client-chosen amounts)

## End-to-end flows
- [ ] C1. Re-run artist approval/publication regression tests against canonical `artists.status` and `portfolio_items` schema.
- [ ] C2. Browser regression: non-artist cannot enter artist/admin tools
- [ ] C3. Browser regression: chat delivery + read receipts
- [ ] C4. Browser regression: report/block dialog on discover + consultation chat

## Security & reliability
- [ ] D1. Historical security scan findings require a fresh scan after current branch/schema reconciliation; do not assume legacy migration reports apply to Tartspace.
- [ ] D2. Re-run RLS tests against the current live schema after migration reconciliation; historical test counts are not evidence for this branch.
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

## G. Store readiness (native, optional for web launch)
- [ ] G1. Capacitor packaging, permissions, screenshots, age ratings (deferred until web launch done)
