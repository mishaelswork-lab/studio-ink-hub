# Tartspace reconciliation implementation plan

## Baseline and stop conditions
Read-only audit of main `2650c2f`: no SQL, backend calls, source edits, deployment or publication. `.env` names `ccfbfcbgljivdkqsayes`; no source names `ufvabnxcpxhusbdgunmb`, so **Tartspace is unverified**. Leave the current backend untouched.

Current code uses `profiles.user_id`, `application_status='approved'`, `portfolio_images`, direct booking inserts, ₹500/₹199 three-month UI, consultations, `daily_designs`/`design_reports`, and public media URLs. Migration `20261127152000` instead expects `status`, `portfolio_items` and `admin_review_artist`, but no saved migration creates `portfolio_items`. OG counters appear only in generated types; schedules hard-code the current backend. These are blockers, not evidence of Tartspace's live state.

## Stage 0 — verify the target
- **Source:** none initially. Produce a source-call/target-contract matrix. After approved connection, regenerate `src/integrations/supabase/types.ts` and update managed binding, `index.html`, `scripts/perf-check.mjs` and MCP metadata; never hand-edit generated client/config.
- **DB/security:** owner confirms Tartspace in the provider UI and supplies secure access without pasted secrets. Read-only inventory verifies identity, columns/FKs, RLS/triggers, RPC signatures, deployed functions, buckets, schedules and ₹399 lifetime/₹49 cover/10% member settings. Capture exact hold/payment/deletion contracts; use a disposable target staging clone.
- **Dependencies/rollback/tests:** stop on wrong identity, production-only access or missing contracts. Nothing changes; the reviewed matrix gates all batches.

## Technical design: consolidated migration package
Do not replay current-backend history. After Stage 0, prepare one reviewed Tartspace-only package: **M1** auth/profile/roles; **M2** artists/OG; **M3** holds/membership/optional referrals; **M4** conversations/designs/storage; **M5** deletion. Use verified target names, explicit grants, role-specific RLS, `(select auth.uid())` and indexes. Apply only to verified staging, then repeat the diff. Never drop ranks, payments or audits for rollback.

## Stage 1 — signup, profiles and customer role
- **Source:** `LoginPage.tsx`, `AuthContext.tsx`, `ProfilePage.tsx`, `ArtistChatsPage.tsx`, `ConsultationChat.tsx`, `useMembership.ts`, auth tests. Query `profiles.id=user.id`; use `get_my_artist_profile` for private artist ownership. Handle unconfirmed email correctly; record consent through an authenticated/verified path.
- **DB/security (M1):** `handle_new_user` idempotently creates `profiles.id=NEW.id` and default `customer` for email/phone/OAuth. No metadata/browser artist/admin roles or membership grants; preserve auth guards/admin verification.
- **Dependencies/rollback:** verified trigger/providers. Revert source atomically; retain valid profiles/roles and fix triggers forward.
- **Tests:** email states, phone/OAuth/repeat signup, trigger retry, role tamper, profile isolation, artist hydration and unsaved edits.

## Stage 2 — active artists and admin review
- **Source:** `usePublicArtists.ts`, `ArtistProfile.tsx`, `BookingPage.tsx`, artist editor/dashboard, `AdminPanel.tsx`, `admin-add-artist`, publication/RLS tests. Public results require `status='active'`, `available=true` and two distinct approved portfolio items. Admin calls only `admin_review_artist`; no direct status writes or duplicate client audits.
- **DB/security (M2):** use verified `status`/`portfolio_items`, not legacy fields. Preserve two-photo approval, pending/suspended resubmission, rejection reasons, audit and hidden default. RPC locks/revalidates admin/state/portfolio; public projection excludes private fields.
- **Dependencies/rollback:** exact RPC/portfolio semantics. Revert callers without deleting approvals/audits.
- **Tests:** statuses, unavailable artists, insufficient/duplicate photos, non-admin RPC, invalid decisions, resubmission and one audit per review.

## Stage 3 — hold-first booking and existing Razorpay flow
- **Source:** `BookingPage.tsx`, `bookingFlow.ts`, MCP `create-booking.ts` and duplicated function MCP code; add an idempotency helper only if absent. Call `create_booking_hold`, deployed `create-razorpay-order`, then existing `verify-razorpay-payment`; preserve waiver/consent and verified-only success. Retry the same attempt; safely replace expired holds. Remove every direct booking insert.
- **DB/security (M3):** preferably no schema change; add only proven constraints/indexes, then revoke client booking inserts. Server validates publication, availability, conflicts, ownership, expiry, attempt/order/user, integer amount/currency and capture. Browser sends identifiers, never prices. Never overwrite target payment functions with legacy versions.
- **Dependencies/rollback:** exact contracts and sandbox keys. Source rollback disables new checkout; holds/payments remain auditable.
- **Tests (sandbox only):** reload/double-click, key reuse, expired hold, unavailable slot, cross-user/tampered payment, duplicate verification, ₹49 and 10%-member integer-paise totals.

## Stage 4 — lifetime membership
- **Source:** `MembershipBanner.tsx`, `useMembership.ts`, `BookingPage.tsx`, dashboard copy/tests. Show ₹399 one-time lifetime, remove renewal/cancel billing copy, refresh benefits only after verified success.
- **DB/security (M3):** if needed, nullable/default-NULL `expires_at`, one active lifetime row per user and server-only entitlement writes. Eligibility requires active plus `expires_at IS NULL`; server computes 10% discount and grants once per captured payment.
- **Dependencies/rollback:** target verifier must support NULL lifetime; otherwise stop for separate function review. Rollback never removes purchased access.
- **Tests:** NULL/expired states, duplicate callback, client-write denial, ₹399 order, discount arithmetic and benefit hydration.

## Stage 5 — conversations/messages
- **Source:** `StartConsultation.tsx`, `ConsultationChat.tsx`, both chats pages, `DiscoverPage.tsx`, both dashboards, `offlineQueue.ts`, `useMembership.ts`, `notify-new-message`, MCP tools/OAuth copy. Keep `/consultation/:consultationId` as a compatibility route backed by target conversations.
- **DB/security (M4):** reuse `conversations`/`messages`; no parallel schema. Migrate legacy rows only with owner approval and verified mapping. Preserve participant RLS, realtime, recipient-only read receipts and bidirectional blocks. Sender is caller/participant; notification recipient/body derives from stored messages.
- **Dependencies/rollback:** target columns and realtime/chat-count rules. Revert adapters without deleting messages; no dual writes.
- **Tests:** outsider access, both block directions, offline dedupe, realtime receipts, sender spoofing, pagination and notification recipient.

## Stage 6 — resumable retention-safe deletion
- **Source:** redesign `delete-account/index.ts`; update `DeleteAccountCard.tsx`, Privacy/Terms copy/tests. Never invoke current `prepare_account_deletion` unchanged.
- **DB/security (M5):** add only missing deletion-job state and stable random pseudonym references for retained bookings/payments. Transactional begin/resume steps assign pseudonyms, verify retained rows, resolve the `customer_id=NULL` policy conflict before detaching identity, and enforce last-admin protection against deletion/demotion races. Check every DB/storage/auth error; make steps idempotent; anonymize personal data and delete auth last. Completed jobs retain no reversible user mapping; clients cannot alter jobs/pseudonyms.
- **Dependencies/rollback:** legal retention decision and complete FK/storage inventory. Failed jobs stop/resume; backup and restore-test staging. Deleted personal data is irreversible.
- **Tests:** customer/artist/last-admin, open bookings, every FK, failure/resume at each step, concurrent admins, stable linked pseudonyms, no direct identifiers, auth deletion last.

## Stage 7 — private storage and signed URLs
- **Source:** `mediaUpload.ts`, `ProfilePage.tsx`, artist editor/dashboard, `ReelCard.tsx`, `usePublicReels.ts`, chat uploads and `s3-presign`. Store object paths, not expiring URLs; remove `getPublicUrl`; refresh short-lived signed URLs.
- **DB/security (M4):** buckets stay private. Align `portfolio/<artist_id>/...`, `avatars/<user_id>/...`, `reels/<artist_id>/...`, `conversations/<conversation_id>/...` with target RLS. Public media requires a server signer that rechecks publication; chat media is participant-only. Deny anonymous listing/cross-user writes; validate type/size/ownership. Disable public S3/CloudFront fallback unless approved.
- **Dependencies/rollback:** target buckets/signer; reversible path mapping, never public-bucket rollback.
- **Tests:** owner operations, cross-user/list denial, approved versus pending media, participant reads, expiry/refresh and deletion cleanup.

## Stage 8 — designs, reports and referrals
- **Source:** `DiscoverPage.tsx`, Profile/Favorites, `AdminPanel.tsx`, `DesignVisibilityPanel.tsx`, `refresh-designs`, `CustomerDashboard.tsx`, `BookingPage.tsx`, payment/security tests. Use target `designs` and `content_reports` (`content_type='design'`); preserve no-repeat feed, seven desktop columns, guest limit and private imports.
- **DB/security (M4/M3):** no duplicate legacy tables; reuse target visibility/report RLS. If referrals are required but absent, optional M3 adds server-generated `referral_codes` and unique `referral_redemptions` tied to booking/payment. Clients read own code only; server controls eligibility, discount and consumption.
- **Dependencies/rollback:** owner chooses referral preservation or hiding. Revert adapters without destructive migration.
- **Tests:** visibility/report permissions, refresh defaults/feed limits; if retained, self-use, replay, cross-user, concurrency and exact discounts.

## Stage 9 — permanent OG allocation
- **Source:** retain `artistOg.ts`, `ArtistOgBadge.tsx`, shared state selector/list; adapt creation/editor/admin paths to verified fields.
- **DB/security (M2):** preserve or add only if absent: restricted per-state counter, atomic locked allocation, immutable rank/state, first-150 badge, no slot reuse and append-only admin-readable allocation audit. Clients cannot write ranks/counters/audit; missing data never implies OG.
- **Dependencies/rollback:** no guessed historical states; backfill needs owner approval/evidence. Never roll back allocated ranks; use forward fixes.
- **Tests:** ranks 1/150/151, independent states, 151+ concurrent signups, retries, tamper, deletion/re-signup and audit completeness.

## Stage 10 — functions, notifications and cutover
- **Source:** reconcile guards, StagingCheck and MCP. Required after contract tests: `auth-guard`, `verify-admin`, `admin-add-artist`, target payment functions, redesigned deletion, `moderate-image`, target-compatible `refresh-designs`, `notify-new-message`, `get-vapid-key`, internal `send-push`, booking reminders/review prompts. Disable `re-engagement` pending consented delivery; keep `scrape-artists` optional/internal; retire `s3-presign` if replaced.
- **DB/security (M4/final):** only required target schedules, using target URLs and `CRON_SECRET`; never copy current-backend jobs. Authenticate callers/participants, reject public internal calls, dedupe deliveries and keep sensitive details out of push payloads.
- **Dependencies/rollback:** verify sandbox/VAPID/cron secrets without exposing values. Disable jobs/functions independently and retain previous target versions. No production deployment is authorized.
- **Tests:** forged/public calls, recipients, expired subscriptions, delivery dedupe, cancellation/deletion suppression, schedules, focused Vitest, build/typecheck and desktop/mobile role journeys.

## Unresolved owner decisions
1. Confirm Tartspace and authorize read-only inspection, then staging-only work; production remains untouched.
2. Preserve referrals with the optional server schema, or hide referral UI when unsupported.
3. Approve evidence-based historical OG backfill; default is new allocations only.
4. With counsel, confirm retention period, permitted pseudonymous fields, artist-content treatment and deletion wording.
5. Approve legacy conversation/media copying; default is no unverified migration.
6. Separately approve production cutover, function deployment, schedules and publication after staging evidence; payments remain sandbox-only.
