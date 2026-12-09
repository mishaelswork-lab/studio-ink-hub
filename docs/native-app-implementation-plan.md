# Android + iOS Native Release Plan

Status: implementation in progress; Capacitor dependency/configuration committed, native project generation pending CI.
Target: Android and iOS in parallel, with the existing web application retained as supporting infrastructure.
Native strategy: reuse the existing Vite + React + TypeScript application and Supabase backend, then package it with Capacitor. Do not create a second app or duplicate backend.

## Repository audit (2026-12-06)

Verified on `launch-readiness-reconciled-2026-12-05`:
- `package.json` has no `@capacitor/*` dependencies or native build scripts.
- No `capacitor.config.*`, `android/`, or `ios/` project was found in the Lovable project file inventory.
- `src/lib/platform.ts` already probes `window.Capacitor` and hides digital-goods purchase UI on native iOS, but it is only a defensive helper until a native runtime exists.
- App routing uses React Router `BrowserRouter`; deep-link and cold-start routing need explicit validation in a native shell.
- `public/sw.js` implements web push. It does not implement native push registration or APNs/FCM token handling.
- The app currently loads Razorpay Checkout JS from the web. Native payment behavior must be separately validated; do not assume the web checkout SDK works inside native shells.
- The existing store-compliance plan records Apple Sign in, in-app account deletion, UGC moderation, age gate, privacy disclosures and iOS digital-goods restrictions. Re-verify each against current code and current store policies; the document is not proof of completion.
- `index.html` contains a Supabase preconnect host that differs from the configured project identifier recorded for this product. Verify the actual runtime `VITE_SUPABASE_URL` before changing the preconnect hint. Do not change backend targets as part of native packaging.

## Implementation checkpoint (2026-12-08)
- Owner-confirmed app display name: `Tart`.
- Owner-selected provisional Android application ID and iOS bundle ID: `com.tart`; availability remains unverified until store developer accounts exist.
- Capacitor 8.6.3 selected and pinned across core, CLI, Android and iOS. It supports Node.js 22 and remains in maintenance through May 30, 2027; this covers the planned January 2027 launch window.
- `capacitor.config.ts` now targets the existing Vite `dist` output; no remote production server URL or signing credentials are embedded.
- Lockfile refresh, web tests/build, native project generation and native compile checks are delegated to the isolated GitHub Actions bootstrap workflow. These are not yet verified.

## Safe implementation sequence

### Phase 0 — source-of-truth and compatibility (before adding packages)
1. Reconcile the active GitHub PR branch with the Lovable project commit. Do not edit Lovable main independently while PR #5 contains unreconciled work.
2. Verify the runtime Supabase URL/project ID from environment configuration without exposing keys. Confirm it is the approved Tartspace project `ufvabnxcpxhusbdgunmb`.
3. Inspect auth redirect URLs, OAuth providers, OTP/deep-link callbacks, storage upload flows, Razorpay order/verification functions and current push subscription flow.
4. Reconfirm iOS/Android payment policy treatment for the actual membership and boost entitlements. Preserve server-side verification; never grant entitlements from client callbacks.

### Phase 1 — Capacitor foundation (additive)
1. [x] Add compatible `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, and `@capacitor/ios` dependencies pinned to 8.6.3.
2. [x] Add `capacitor.config.ts` using app ID `com.tart`, app name `Tart`, `webDir: "dist"`, and no hard-coded production server URL.
3. [x] Add native build/sync/open scripts and Node.js 22 engine requirement.
4. [ ] Generate Android and iOS native projects after lockfile, web tests/build and native compile checks pass in CI. Keep signing credentials out of Git.
5. [x] Preserve the normal hosted web build and existing service worker behavior.

### Phase 2 — native experience
- Handle safe areas, status bar, keyboard resize, back navigation, app lifecycle, offline/error states and external URL opening.
- Use native photo picker/camera only when needed and request permissions at point of use.
- Implement native push registration and secure token lifecycle; retain web push for browsers.
- [x] Add native OAuth callback handling for cold starts and already-running app using PKCE and the OS-managed browser.
- [x] Register `com.tart://auth/callback` in generated Android and iOS projects during CI scaffolding; verify the generated manifests and builds in CI.
- Add universal/app links for the production web domain once it is finalized.
- Audit file uploads, image compression, large video uploads, downloads and share flows on real devices.
- Add platform-aware error reporting without logging tokens or personal content.

### Phase 3 — store compliance and payment gates
- Verify Sign in with Apple where required by the final sign-in provider set.
- Verify in-app account deletion and backend deletion/retention behavior before submission.
- Verify report/block coverage, moderation response process, age rating, privacy labels and Play Data Safety declarations.
- Keep real-world booking/service payments distinct from digital features.
- Do not expose iOS membership/boost checkout until an App Store-compliant purchase path is approved and implemented. Do not assume hiding a button alone is sufficient; enforce entitlements server-side.
- Validate Android payment policy and Razorpay behavior in a test environment.
- No live charges, refunds, production credentials or store submissions without owner approval.

### Phase 4 — verification and release
- CI: install/lockfile check, lint, TypeScript, unit tests, web build, Android build, iOS build.
- Test on physical Android and iPhone devices: signup/login, OAuth/OTP return, discovery, portfolio uploads, chat, push, booking, payment sandbox, account deletion, report/block, background/resume and deep links.
- Test customer, artist and admin permission boundaries.
- Prepare store screenshots, descriptions, age ratings, privacy declarations, support URL, review credentials (least privilege), signing and release tracks.
- Release Android and iOS independently after explicit owner approval. Keep web infrastructure available for legal/support pages, app links and fallback access.

## Current blockers / owner inputs
- App display name and provisional bundle/package ID are owner-confirmed (`Tart`, `com.tart`); public availability cannot be confirmed until developer accounts exist.
- Apple Developer and Google Play Console accounts, signing and store access are owner-controlled.
- Final production web domain is not required to start native scaffolding, but it is needed for production OAuth redirects, app/universal links and CORS allowlisting.
- Need a verified disposable Supabase test project and test accounts for end-to-end security testing.

## Guardrails
- No production migrations, deploys, DNS changes, live payment credentials, real charges/refunds, signing-key commits or store submissions without explicit approval.
- Keep all work on the active launch branch until PR review; do not overwrite Lovable main or merge PR #5 as a shortcut.


## 8 December 2026 — CI and authentication hardening

- Native OAuth return routes are restricted to the customer or artist dashboard.
- Artist phone OTP input is normalized to a valid Indian mobile number and six-digit code before submission.
- Native bootstrap workflow supports manual dispatch; CI test steps use isolated placeholder Supabase configuration and never point tests at production.
- The authoritative PR bootstrap workflow now registers the `com.tart://auth/callback` URL scheme after Capacitor project generation and before sync.
- GitHub Actions run #1134 (2026-12-08): web production build, unit tests, native project generation and Android debug APK build passed; iOS simulator build failed because the expected `ios/App/App.xcworkspace` path was absent.
- Launch-branch CI workflow fix committed as `174d1dc3c1e2e9e8b805e85bc44cabf77c81c8aa`: build step now accepts either the generated Xcode workspace or project path, and the web build runs before Deno dependency setup. Launch-branch quality workflow run #1135 passed (lint, TypeScript, web build, Edge Function checks and unit tests).
- Superseded by PR run #1137 on 9 December: Android debug APK and iOS simulator builds both passed.

## 9 December 2026 — native baseline and P1/P2 continuation

- GitHub Actions PR run #1137 passed the complete native bootstrap: web production build, unit tests, Capacitor Android/iOS project generation, Android debug APK build, and iOS simulator build. This is CI verification only; no physical-device test, signing, or store release has occurred.
- Added Android hardware-back handling inside React Router. On a route with history it navigates back; at a nested route without history it returns to the app home; at home it exits the app.
- Improved ReelCard performance: offscreen video preload is limited to metadata, Data Saver prevents autoplay and pauses visible playback, and playback state follows the actual media promise.
- Improved ReelCard accessibility with explicit labels and pressed states for playback, like, save and mute controls.
- Data Saver storage reads/writes now fail safely when browser storage is unavailable.
- Hardened browser push registration: no placeholder VAPID key fallback, checks the current authenticated user matches the requested owner, validates the provider key and subscription keys, and checks the database upsert result. Browser push registration explicitly does not pretend to register native APNs/FCM tokens.
- Added Facebook sign-in to the artist portal through Supabase OAuth; artist role verification remains required on return. Customer Google/Facebook buttons are present on the native branch.
- These source changes are committed on the native branch but need a fresh CI run after the latest commits and physical-device regression testing.
- Native camera/photo selection currently uses HTML file inputs; verify the actual Capacitor picker/camera behavior on Android and iOS before deciding whether a dedicated Camera plugin is necessary.
- Native push remains unimplemented: it needs an FCM project and google-services.json, Apple Push capability/APNs credentials, a native token schema and server-side sender. Do not treat the existing web-push subscription table as a native token store.
- Account deletion remains blocked for redesign: its current Edge Function references legacy consultations tables, ignores several database/storage errors, omits canonical conversations/messages/design_requests, and attempts artist deletion despite retained booking/payment/review foreign keys. It must not be deployed. The owner must confirm how artist identity/public portfolio and conversation history are retained or removed while preserving required financial/dispute records.
- No production migrations, Edge Function deployments, PR merges, payments, DNS changes, signing, or store submissions were performed.

- CI audit found the launch-branch workflow explicitly skipped the `quality` job for native PRs; once generated native projects existed, the bootstrap job skipped too, leaving later source changes without lint/typecheck/unit-test coverage. Removed that exclusion on the launch branch (commit `c09544a`) so native PR changes receive the normal quality checks as well as native build checks.

## Remaining P1/P2 owner-gated work — 9 December 2026

- Artist self-registration is not implemented in this branch: artists are currently created through the admin-only `admin-add-artist` flow, then sign in and complete their pending profile. The product brief expects artist self-registration; a secure self-application flow must be added before public launch if that remains the requirement.
- Account deletion cannot be safely patched as a simple table-name substitution. The live schema retains artist rows through bookings, payments, conversations, designs and portfolio foreign keys. The redesign needs a transactional database cleanup plus storage cleanup, preserving financial/dispute evidence and explicitly defining what happens to artist identity, portfolio media, reviews and conversation history.
- Native push is blocked on owner-controlled Firebase and Apple Developer configuration. Existing browser Web Push has been hardened, but native APNs/FCM delivery is not implemented.
- Latest run #1146 on the current PR head skipped quality checks because the base workflow excluded the native branch; the native bootstrap also skipped because generated projects already exist. The base workflow exclusion has now been removed in launch-branch commit `c09544a`. A fresh PR run using that updated base workflow is still required to verify the latest source changes.
- The physical-device camera/photo picker, background/resume, OAuth callback, push, uploads, and navigation journeys remain untested. Simulator/build success is not device QA.

## Account deletion and abuse-evidence policy — owner-approved direction (9 December 2026)

- Every account receives a permanent, unique, non-reassignable internal ArtSpace reference number. This is a platform-generated pseudonymous identifier, not Aadhaar, PAN, a phone number, or another government identifier.
- Keep the mapping between this reference and identifying account records in a separately protected identity vault/table with strict service-role/admin-case access, encryption, access logging and no ordinary client reads. The reference is for record linkage and accountability, not proof of a person's real-world identity.
- On account deletion, deactivate authentication/access and remove or anonymise ordinary profile data, public artist listing and portfolio media where legally and operationally appropriate. Do not cascade-delete financial/booking records.
- Retain booking, payment, refund, dispute and legally required records linked to the permanent ArtSpace reference. Keep only identity fields necessary for the applicable lawful purpose and retention period; apply documented retention schedules and legal holds rather than indefinite blanket retention.
- Add a report action to individual chat messages (and a conversation-level report route where appropriate). Capture the reported message plus a bounded surrounding context, conversation and sender ArtSpace references, timestamps, report reason/category, reporter reference, attachment metadata/content where necessary, and evidence hashes. Prevent edits/deletion from altering preserved evidence.
- Reported conversation evidence must survive account deletion while a case is open or subject to a documented retention/legal hold. Restrict access to authorised moderation/legal personnel; log every view/export/action; preserve chain-of-custody metadata. Do not expose preserved copies to ordinary chat participants after deletion.
- Unreported chats are not automatically retained forever. Apply the published chat retention/deletion schedule and any applicable legal hold.
- Build a case workflow: report received, triage, evidence preserved, moderation decision, appeal/escalation, closure and retention-expiry review. Support urgent escalation for credible threats, exploitation, fraud or other serious illegal activity; disclose records only through valid lawful process and authorised channels.
- Retention periods, required identity fields, reporting/grievance workflow, privacy notice and lawful disclosure procedures require review by Indian privacy/intermediary counsel before production rollout. The IT Rules contain preservation duties for certain removed/disabled information and associated records (including a 180-day period and longer periods where lawfully required); this is not a blanket basis to retain every user's full chat indefinitely.
- Implementation is not yet complete. Before coding, inspect live schema and storage dependencies, define case/evidence tables and retention jobs, add least-privilege RLS and audit logging, and test account deletion/report preservation in a disposable environment. No production data deletion or migration is authorised by this policy decision alone.

## Account deletion and message-report implementation checkpoint — 9 December 2026

- Added an additive, not-yet-applied migration `20261209120000_user_references_and_message_evidence.sql`.
- The migration creates a private, non-reassignable `TART-##########` reference for each existing and future auth user. The mapping deliberately has no auth.users foreign key so it survives account deletion; direct access is restricted and the existing private schema function privileges used by messaging RLS are preserved.
- Added customer/artist reference-code snapshots to bookings and payments, backfill for existing records, and triggers to stamp references on new/updated financial records.
- Made content report reporter identity nullable (the existing FK already uses ON DELETE SET NULL) so reports survive reporter deletion.
- Added a private message-evidence store. An insert report for content_type='message' validates that the reporter is a conversation participant, captures the complete conversation including message bodies, sender reference codes and attachment JSON metadata, and stores a SHA-256 integrity hash. Evidence is retained under a hold by default.
- Added an admin-only evidence retrieval RPC that checks the admin role and writes an admin audit-log entry on every evidence view.
- Updated the chat interface so a user can report an individual received message, rather than only the latest message. Updated the report copy to explain confidential evidence preservation.
- Added an admin panel control to view preserved evidence through the audited RPC.
- Reworked the delete-account Edge Function to call the transactional `prepare_account_deletion` RPC before deleting the Auth identity. The replacement database function keeps entire conversations with retained evidence and deletes unreported conversations; booking/payment records retain their reference codes.
- Important limitation: attachment JSON metadata/URLs are captured, but binary attachment objects are not yet copied into a dedicated evidence bucket. Storage retention for reported attachments remains to be designed and tested.
- Important legal limitation: all evidence holds remain active by default; no automated evidence purge or retention schedule is enabled. Counsel must approve case-closure and retention periods before release.
- No migration has been applied to the live Tartspace database, no Edge Function deployed, no account deleted, and no evidence accessed or modified in production.
- Validation status: source changes committed to native branch; GitHub PR CI has not yet produced a fresh run for this exact head. Disposable database integration tests are still required for signup reference allocation, financial stamping, message report capture, admin access auditing, reported/unreported conversation deletion and Auth deletion cascades.


## Free CI verification pipeline (9 Dec 2026)

- Supabase local CLI runs on a disposable GitHub Actions runner; it must not link to or migrate the hosted Tartspace project.
- The CI database job applies the complete migration history locally, then checks evidence-table privacy, RPC execution grants, SECURITY DEFINER status, reporter nullability, and the message-evidence trigger.
- The macOS CI job now always syncs and builds the checked-in Android and iOS projects. Existing native project folders no longer cause the build to be skipped.
- The CI workflow uses placeholder Vite Supabase settings only for build/test execution; no production credentials are required.
- No hosted Supabase branch, paid service, production migration, deployment, signing credential, or real payment is used.
- Behavioral account-deletion tests with realistic auth/profile/booking/conversation fixtures remain separate from schema/grant smoke checks and must pass before production migration approval.

- Native callback verification now asserts the complete Android scheme/host/path and preserves existing iOS URL types when adding the Tart callback.

- CI discovered that the repository's historical migration chain is not a complete replayable baseline: the 20261127152000 migration references `public.portfolio_items`, which is present in the live Tartspace schema but is not created by the checked-in migration history. The database test therefore uses an isolated minimal fixture matching the relevant live columns and applies the new evidence migration directly. This validates the new migration's DDL and grants, not the entire historical schema or full account-deletion behavior.

- The disposable database fixture now exercises a reported-message capture, evidence hash/reference snapshot, audited admin read, denial for non-admin access, account-deletion preparation, and survival of the reported conversation/evidence/reference mapping after simulated Auth deletion.
- The CI Edge Function type-check list explicitly includes `delete-account/index.ts`.

- CI's full historical migration replay is intentionally not used for the new feature test because the repository baseline omits schema objects already present in hosted Tartspace. The isolated PostgreSQL/Supabase fixture instead exercises the new migration and the account-deletion/evidence paths without touching the hosted project.

- CI pins the Supabase CLI to stable 3.5.0 via setup-cli v3, avoiding the GitHub-release API lookup rate limit encountered with an unpinned `latest` install.

- Corrected the base CI workflow so Bun continues to use its own `latest` channel while Supabase CLI is pinned separately to 3.5.0.

- Fixed the Deno CI command continuation so the delete-account Edge Function is passed as a source file to `deno check` rather than interpreted as a standalone shell token.

- Database verification now starts only the disposable local Postgres service (`supabase db start`) and bootstraps the minimal Auth roles/schema in a fixture, avoiding automatic replay of the incomplete historical migration chain and avoiding unnecessary Supabase service containers.

- The migration smoke test now uses a single ephemeral PostgreSQL 17 GitHub Actions service container. The fixture supplies only the Supabase Auth roles/schema needed for the migration; no hosted Supabase project, Supabase CLI stack, or paid branch is involved.

- The first isolated Postgres execution applied the migration successfully; the behavioral test exposed a missing `updated_at` column in the local Auth fixture. The fixture has been corrected to match the insert shape used by the test.
