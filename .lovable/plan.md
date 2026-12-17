# Tartspace reconciliation implementation plan

## Baseline and approval boundary
Read-only audit: main `2650c2f`; no SQL, backend calls, source edits, deployment or publication. `.env` names `ccfbfcbgljivdkqsayes`; Tartspace `ufvabnxcpxhusbdgunmb` is **unverified**. Leave the current backend untouched.

Current code uses `profiles.user_id`, approved/`portfolio_images` artists, direct booking inserts, ₹500/₹199 three-month UI, consultations, legacy design/report tables and public media URLs. Migration `20261127152000` expects `status`, `portfolio_items` and `admin_review_artist`, but `portfolio_items` has no saved creation migration. OG counters lack a saved migration; schedules hard-code the current backend. None of this verifies Tartspace's live schema.

## Stage 0 — verify target before implementation
- **Files:** initially none. Build a source-call/target matrix. After approved connection, regenerate `src/integrations/supabase/types.ts`; update managed binding, `index.html`, `scripts/perf-check.mjs` and MCP metadata, never generated files directly.
- **DB/RLS:** owner confirms Tartspace in the provider UI; no pasted secrets. Read-only inventory verifies identity, schema/FKs, policies/triggers, RPCs, functions, buckets, schedules and ₹399 lifetime/₹49 cover/10% member settings. Capture exact hold/payment/deletion contracts; use a disposable staging clone.
- **Gate/rollback:** stop on wrong identity, production-only access or missing contracts; nothing changes.
- **Tests:** a reviewed matrix must account for every client call before later batches.

## Technical design: consolidated migration package
Do not replay current-backend history. After Stage 0, prepare one Tartspace-only additive package: **M1** auth; **M2** artists/OG; **M3** booking/membership/optional referrals; **M4** chat/designs/storage; **M5** deletion. Use verified names, explicit grants, role RLS, `(select auth.uid())` and indexes. Apply only to verified staging, then diff again. Never drop ranks, payments or audits for rollback.

## Staged implementation

### Stage 1 — signup, profiles and default customer role
- **Files:** `LoginPage.tsx`, `AuthContext.tsx`, `ProfilePage.tsx`, `ArtistChatsPage.tsx`, `ConsultationChat.tsx`, `useMembership.ts`, auth tests. Query `profiles.id=user.id`; use `get_my_artist_profile` for private ownership. Handle unconfirmed email and authenticated consent.
- **DB/RLS (M1):** `handle_new_user` idempotently creates `profiles.id=NEW.id` and default `customer` for email/phone/OAuth. Browser/metadata cannot grant artist/admin roles or membership; preserve auth guards.
- **Gate/rollback:** verified trigger/providers. Revert source atomically; retain valid profiles/roles and fix triggers forward.
- **Tests:** confirmation states, phone/OAuth/repeat signup, trigger retry, role tamper, profile isolation and artist hydration.

### Stage 2 — active artists and admin review
- **Files:** `usePublicArtists.ts`, `ArtistProfile.tsx`, `BookingPage.tsx`, artist editor/dashboard, `AdminPanel.tsx`, `admin-add-artist`, publication tests. Public results require `status='active'`, `available=true` and two distinct approved portfolio items. Admin uses only `admin_review_artist`; no direct status writes/client audits.
- **DB/RLS (M2):** use verified `status`/`portfolio_items`, not legacy fields. Preserve two-photo approval, resubmission, rejection/audit and hidden default. RPC locks/revalidates admin/state/portfolio; public reads exclude private fields.
- **Gate/rollback:** exact RPC/portfolio semantics. Revert callers without deleting approvals/audits.
- **Tests:** statuses, availability, photo rules, non-admin RPC, invalid decisions, resubmission and one audit per review.

### Stage 3 — hold-first booking and existing Razorpay flow
- **Files:** `BookingPage.tsx`, `bookingFlow.ts`, MCP `create-booking.ts` and duplicated function MCP code; add an idempotency helper if absent. Call `create_booking_hold`, deployed `create-razorpay-order`, then existing `verify-razorpay-payment`; preserve waiver/consent and verified-only success. Retry the same attempt, replace expired holds safely and remove all direct booking inserts.
- **DB/RLS (M3):** preferably none; add only proven constraints/indexes, then revoke client booking inserts. Server validates artist/slot availability, ownership, hold expiry, attempt/order/user, integer amount/currency and capture. Browser sends identifiers, never prices. Never overwrite target payment functions with legacy versions.
- **Gate/rollback:** exact contracts and sandbox keys. Source rollback disables new checkout; holds/payments remain auditable.
- **Tests (sandbox only):** retry/reload, expired hold, unavailable slot, cross-user/tampered payment, duplicate verification, ₹49 and 10%-member integer-paise totals.

### Stage 4 — lifetime membership
- **Files:** `MembershipBanner.tsx`, `useMembership.ts`, `BookingPage.tsx`, dashboard copy/tests. Show ₹399 one-time lifetime, remove renewal/cancel billing copy and refresh benefits only after verified success.
- **DB/RLS (M3):** if needed, nullable/default-NULL `expires_at`, one active lifetime row per user and server-only writes. Eligibility requires active plus NULL expiry; server computes 10% discount and grants once per captured payment.
- **Gate/rollback:** target verifier must support NULL lifetime; otherwise stop for separate function review. Rollback never removes purchased access.
- **Tests:** NULL/expired states, duplicate callback, client-write denial, ₹399 order, discount arithmetic and benefit hydration.

### Stage 5 — conversations/messages
- **Files:** `StartConsultation.tsx`, `ConsultationChat.tsx`, both chats pages, `DiscoverPage.tsx`, both dashboards, `offlineQueue.ts`, `useMembership.ts`, `notify-new-message`, MCP/OAuth copy. Keep `/consultation/:consultationId` as a compatibility route backed by target conversations.
- **DB/RLS (M4):** reuse `conversations`/`messages`; no parallel schema or unapproved legacy copying. Preserve participant RLS, realtime, recipient-only read receipts and bidirectional blocks. Sender is caller/participant; notification recipient/body derives from stored messages.
- **Gate/rollback:** target columns and realtime/chat-count rules. Revert adapters without deleting messages; no dual writes.
- **Tests:** outsider access, both block directions, offline dedupe, realtime receipts, sender spoofing, pagination and notification recipient.

### Stage 6 — resumable retention-safe deletion
- **Files:** redesign `delete-account/index.ts`; update `DeleteAccountCard.tsx`, Privacy/Terms copy/tests. Never invoke current `prepare_account_deletion` unchanged.
- **DB/RLS (M5):** add only missing deletion-job state and stable random pseudonyms on retained bookings/payments. Transactional resumable steps assign/verify pseudonyms, resolve the `customer_id=NULL` policy conflict before detaching identity, and prevent last-admin deletion/demotion races. Check every DB/storage/auth error; make steps idempotent, anonymize personal data and delete auth last. Completed jobs keep no reversible user mapping; clients cannot alter jobs/pseudonyms.
- **Gate/rollback:** legal retention decision and complete FK/storage inventory. Failed jobs stop/resume; backup and restore-test staging. Deleted personal data is irreversible.
- **Tests:** customer/artist/last-admin, open bookings, every FK, failure/resume at each step, concurrent admins, stable linked pseudonyms, no direct identifiers, auth deletion last.

### Stage 7 — private storage and signed URLs
- **Files:** `mediaUpload.ts`, `ProfilePage.tsx`, artist editor/dashboard, `ReelCard.tsx`, `usePublicReels.ts`, chat uploads and `s3-presign`. Store object paths, not expiring URLs; remove `getPublicUrl`; refresh short-lived signed URLs.
- **DB/RLS (M4):** buckets stay private. Align `portfolio/<artist_id>/...`, `avatars/<user_id>/...`, `reels/<artist_id>/...`, `conversations/<conversation_id>/...` with target policies. A server signer rechecks public media publication; chat media is participant-only. Deny anonymous listing/cross-user writes; validate files/ownership. Disable public S3/CloudFront fallback unless approved.
- **Gate/rollback:** target buckets/signer; reversible path mapping, never public-bucket rollback.
- **Tests:** owner operations, cross-user/list denial, approved versus pending media, participant reads, expiry/refresh and deletion cleanup.

### Stage 8 — designs, reports and referrals
- **Files:** `DiscoverPage.tsx`, Profile/Favorites, `AdminPanel.tsx`, `DesignVisibilityPanel.tsx`, `refresh-designs`, `CustomerDashboard.tsx`, `BookingPage.tsx`, payment/security tests. Use target `designs` and `content_reports` (`content_type='design'`); preserve no-repeat/seven-column/guest-limit behavior and private imports.
- **DB/RLS (M4/M3):** no duplicate legacy tables; reuse target visibility/report policies. If referrals are required but absent, optional M3 adds server-generated `referral_codes` and unique `referral_redemptions` tied to booking/payment. Clients read own codes; server controls eligibility/discount/consumption.
- **Gate/rollback:** owner chooses referral preservation or hiding. Revert adapters without destructive migration.
- **Tests:** visibility/report permissions, refresh defaults/feed limits; if retained, self-use, replay, cross-user, concurrency and exact discounts.

### Stage 9 — permanent OG allocation
- **Files:** retain `artistOg.ts`, `ArtistOgBadge.tsx`, shared state selector/list; adapt creation/editor/admin paths to verified fields.
- **DB/RLS (M2):** preserve or add only if absent: restricted per-state counter, atomic allocation, immutable rank/state, first-150 badge, no slot reuse and append-only admin-only audit. Clients cannot write ranks/counters/audit; missing data never implies OG.
- **Gate/rollback:** no guessed historical states; backfill needs owner approval/evidence. Never roll back allocated ranks; use forward fixes.
- **Tests:** ranks 1/150/151, independent states, 151+ concurrent signups, retries, tamper, deletion/re-signup and audit completeness.

### Stage 10 — functions, notifications and cutover
- **Files:** reconcile guards, StagingCheck and MCP. Required after contract tests: `auth-guard`, `verify-admin`, `admin-add-artist`, target payment functions, redesigned deletion, `moderate-image`, target `refresh-designs`, `notify-new-message`, `get-vapid-key`, internal `send-push`, booking reminders/review prompts. Disable `re-engagement` pending consented delivery; `scrape-artists` stays optional/internal; retire replaced `s3-presign`.
- **DB/RLS (M4/final):** only required target schedules with target URLs/`CRON_SECRET`; never copy current-backend jobs. Authenticate callers/participants, reject public internal calls, dedupe deliveries and omit sensitive push content.
- **Gate/rollback:** verify sandbox/VAPID/cron secrets without exposing values. Disable jobs/functions independently and retain previous target versions. No production deployment is authorized.
- **Tests:** forged/public calls, recipients, expired subscriptions, delivery dedupe, cancellation/deletion suppression, schedules, focused Vitest, build/typecheck and desktop/mobile role journeys.

## Unresolved owner decisions
1. Confirm Tartspace and authorize read-only inspection, then staging-only work; production remains untouched.
2. Preserve referrals with the optional server schema, or hide referral UI when unsupported.
3. Approve evidence-based historical OG backfill; default is new allocations only.
4. With counsel, confirm retention period, permitted pseudonymous fields, artist-content treatment and deletion wording.
5. Approve legacy conversation/media copying; default is no unverified migration.
6. Separately approve production cutover, function deployment, schedules and publication after staging evidence; payments remain sandbox-only.
