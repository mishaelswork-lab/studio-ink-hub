# Native release and account-deletion readiness audit — 10 December 2026

Target: Tartspace Supabase project `ufvabnxcpxhusbdgunmb`
Repository: `mishaelswork-lab/studio-ink-hub`
Audit branch: `audit/native-release-readiness-2026-12-10`
Base: `native-release-foundation-2026-12-06`

Scope: read-only review of native configuration, OAuth wiring, account deletion implementation, privacy disclosures, and current Supabase advisor warnings. No production writes, migrations, deployments, secrets changes, or payment actions were performed.

## Executive summary

The native foundation is present and prior CI verified Android debug and iOS simulator builds. This audit identified several items that should be closed before store submission or real customer onboarding.

## P1 — Account deletion does not match the approved evidence-retention design

### Live production behaviour (read-only function-definition inspection)

The currently deployed `public.prepare_account_deletion(p_user_id uuid)`:

- Deletes all messages in conversations involving the user or their artist profile.
- Deletes those conversations.
- Does not preserve reported-message snapshots or attachment evidence.
- Nulls booking and payment customer IDs but does not attach durable `TART-##########` reference codes.
- Does not use a private user-reference map.

The live schema inspection also found no `public.user_reference_map` table and no reference-code columns on `bookings` or `payments`. The durable reference/evidence implementation exists only in the staged migration package and has not been applied.

This conflicts with the previously approved product requirement to preserve reported/legally relevant evidence and retain booking/payment records under a unique ArtSpace reference.

**Risk:** account deletion can destroy reported conversation evidence and remove the link needed for later lawful record retrieval.

**Required before launch:** reconcile and test the staged migration against the exact live schema; verify report/message/attachment relationships, unique reference allocation, role-limited evidence retrieval, audit trails, and deletion ordering. Keep the migration unapplied until owner approval. Do not run account deletion against production as a test.

### Additional account-deletion and consent implementation mismatches

- The Edge Function source comment claims reported conversations are preserved, but the live SQL function deletes all messages/conversations for the deleting customer or artist. The SQL function is the operative behaviour; the comment is misleading.
- `DeleteAccountCard.tsx` tells users completed booking/payment records are retained in de-identified form only because tax and dispute law requires it. The live SQL nulls customer IDs but currently has no durable ArtSpace reference columns/map. The exact legal retention basis and period are not encoded in the implementation.
- `consent.ts` logs analytics-cookie decisions to `consent_records`, but sign-up privacy consent is stored in Auth user metadata, not in that consent table. Its backend insert errors are swallowed, so the UI can proceed without a persisted audit record even though the policy says every consent decision is logged.
- The account deletion UI reports success after the Edge Function succeeds; it does not surface a separate retention summary to the user.

## P1 — Privacy policy does not describe consent-record retention accurately

The published `PrivacyPolicy.tsx` says account deletion removes consent records.

Live schema inspection shows `consent_records.user_id` has a foreign key to `auth.users(id)` with `ON DELETE SET NULL`. The live `prepare_account_deletion` function does not delete consent rows. Therefore, after Auth deletion, consent rows are retained with a null user ID (pseudonymised/unlinked), not removed.

**Required:** decide the intended retention basis and duration with legal counsel, then align policy language and implementation. Do not delete or alter records until the retention decision is approved. Explain the difference between withdrawing analytics consent and retaining a minimal consent audit record.

## P1 — Social sign-in provider configuration and review

Product decision: Google is the primary sign-in method; Facebook (Meta) is the alternative. Apple Sign-In is deferred and is not a launch dependency for the current release plan.

Both customer and artist login screens now show Google first and Facebook second. Native OAuth uses the shared PKCE/deep-link flow; web Google continues through the existing Lovable OAuth broker and Facebook uses Supabase OAuth directly.

**Required:** verify Google and Facebook provider configuration in the correct Tartspace Supabase project, allowed redirect URLs, and real web/native redirects on devices. Confirm the final App Store review treatment of the selected social-login configuration before submission. Do not enable Apple sign-in without first implementing its account-deletion token-revocation requirement.

## P1 — Native OAuth startup listener is not awaited before React mounts

`src/main.tsx` invokes `registerNativeOAuthDeepLinks()` with `void` and immediately mounts React. The helper awaits `App.addListener('appUrlOpen', ...)` before checking `App.getLaunchUrl()`. The comment says listeners are registered before mounting, but the caller does not await completion.

**Risk:** a very early warm deep-link event could arrive before listener registration finishes. Cold-start URL handling is explicitly checked after listener registration, but timing still needs a device test.

**Required:** make startup ordering explicit (e.g. await registration before mounting, with bounded failure handling) and test cold-start and warm-start callbacks on both platforms. Do not change auth/session logic without regression tests.

### Customer sign-in and consent detail

The customer sign-up form sets `privacy_consent`, `terms_accepted`, and `consent_policy_version` in Auth user metadata. The shared consent helper writes only the `analytics_cookies` purpose to `consent_records`. The two consent types therefore have different storage and deletion behaviour and should not be described as one uniform immutable consent log.

## P2 — Android manifest permission scope is minimal

The checked-in Android manifest declares INTERNET only. The app currently uses HTML file inputs for profile image uploads in the inspected profile screen, and the dependency list does not include Capacitor Camera or Push Notifications plugins.

This is not automatically a defect: system photo pickers can avoid broad media permissions. However, native camera capture and push notifications are not established by the inspected dependency/configuration set.

**Required:** decide whether launch requires camera capture and push notifications. If yes, implement the minimal platform APIs and permission rationale, then test denial/revocation paths. If no, keep permissions absent and remove unsupported feature promises. Do not add broad storage permissions pre-emptively.

## P2 — iOS native configuration checks

- URL scheme `com.tart` is registered in `ios/App/App/Info.plist`.
- `SceneDelegate.swift` forwards URL contexts to Capacitor's SceneDelegateProxy.
- `AppDelegate.swift` configures the scene delegate.
- The checked-in iOS plist has no camera/photo usage-description strings. Current UI inspected uses HTML file input, not an explicit native Camera plugin.
- No Apple Sign-In entitlement was established by this read-only check.

Physical iPhone/iPad checks remain necessary for OAuth, file selection, app lifecycle, keyboard/safe areas, and any camera/push feature that is included.

## P2 — Supabase advisor warnings to address carefully

Fresh live advisor query on 10 December 2026:

- 13 authenticated-callable SECURITY DEFINER functions: warning. These were separately audited; do not blindly revoke authenticated execution or convert them to SECURITY INVOKER.
- 16 RLS policies flagged for per-row auth function evaluation: candidate for `(select auth.uid())` / `(select auth.role())` style optimization where semantics remain identical.
- 13 multiple-permissive-policy warnings: require policy-equivalence review before consolidation.
- 18 unused-index notices: no index should be dropped without representative workload evidence.
- No critical security, performance, or health findings were returned in the queried categories.

The advisor counts are warnings, not proof of exploitable vulnerabilities. Any RLS change must preserve the current role/action/USING/WITH CHECK truth table and be tested against customer, artist, admin, anon, and service-role contexts.

## Completed checks

- Confirmed app ID `com.tart` in Capacitor config and Android namespace/applicationId.
- Confirmed Android deep-link intent filter for `com.tart://auth/callback`.
- Confirmed iOS URL scheme `com.tart` and SceneDelegate URL forwarding.
- Confirmed native OAuth helper uses Supabase PKCE, OS browser, code exchange, and a constrained post-login destination.
- Confirmed customer and artist login UI now offer Google first and Facebook second; Apple sign-in is deferred.
- Inspected live account-deletion function definition and consent-record FK.
- Queried live Supabase advisor warnings.

## Not tested / owner action

- No physical Android or iOS device was available for this audit.
- Google/Facebook provider enablement and real provider redirects were not independently confirmed from the Supabase connector.
- No account deletion was executed.
- No production migration was applied.
- No changes were made to production policies, tables, secrets, Edge Functions, or data.
- Native CI was previously green for Android debug and iOS simulator build jobs; that prior result is not a fresh run of this audit branch.

## Recommended execution order

1. Finish and approve the durable account-reference + reported-evidence migration package; verify it against live schema without applying it.
2. Align privacy policy language with the approved retention decision.
3. Verify Google and Facebook provider settings, redirects, and customer/artist flows; keep Apple Sign-In deferred unless the owner revisits the decision.
4. Make native OAuth listener startup deterministic and run deep-link tests.
5. Decide whether camera and push notifications are launch features; implement only what is needed.
6. Prepare an RLS optimization migration with before/after policy truth-table tests; apply only after explicit owner approval.
7. Complete device tests, store privacy declarations, and store submission review.

## Change control

This is an audit document on a separate Git branch. It does not alter the native release branch or production. No migration, deployment, publishing, DNS change, live payment, or production data mutation is authorized by this document.


## Follow-up implementation — deterministic native startup

On the audit branch only, `src/main.tsx` now waits for native deep-link listener registration to finish before mounting React. The small `src/lib/bootstrap.ts` helper still mounts the app if listener registration fails, while logging the failure, so a native listener issue does not leave the app blank. This removes the previous fire-and-forget race between `App.addListener('appUrlOpen')` and React startup.

Added `src/lib/bootstrap.test.ts` with two focused cases:
- app mount waits until listener registration resolves;
- app still mounts and reports the error if listener registration rejects.

The GitHub Actions workflow was not triggered for the audit branch commit, and the connected GitHub tools expose no direct local test runner. Therefore these tests are committed but **not yet executed**. Run `npm test -- --run src/lib/bootstrap.test.ts`, then `npm run build` and TypeScript check in the next available CI/Lovable environment. Physical-device cold/warm OAuth callback tests remain required.


## Follow-up implementation — social sign-in decision and CI coverage

On this audit branch only:
- Google remains the primary social sign-in option and Facebook remains the alternative on both customer and artist login screens.
- Removed the customer and artist Apple buttons and narrowed the provider handler types to Google/Facebook. Apple Sign-In is deferred; no Apple provider setup or token-revocation work is needed for this release direction unless the decision changes.
- Expanded `.github/workflows/native-foundation-bootstrap.yml` to watch the audit branch, check out the triggering ref instead of always checking out the release branch, and include the new bootstrap helper/test paths.

Verification status:
- Static source inspection confirms both login screens retain Google and Facebook and no longer expose Apple.
- The latest login-screen commits were fetched back from the audit branch. GitHub's commit workflow-run lookup returned no push runs for the latest commit, so no new CI execution is claimed.
- Google/Facebook provider enablement in Tartspace and physical-device redirects remain unverified.
- No production provider settings or secrets were changed.

Owner/legal decision remains: do not change retention wording or retention behaviour until the precise statutory basis, retention periods, and evidence access policy are approved. The currently published privacy policy statements do not match live deletion/consent behaviour; this is a launch blocker requiring legal review and implementation alignment.


## Current store-policy cross-check (official sources checked 10 December 2026)

### Social login and Apple review decision

The selected launch providers are Google (primary) and Facebook (alternative). Before submission, confirm the applicable App Store review requirements for the exact account-creation/login configuration and ensure the offered sign-in option meets Apple's privacy and account requirements. Apple Sign-In is deferred and is not implemented on the current audit branch.

Official source: https://developer.apple.com/app-store/review/guidelines/ (Guideline 4.8).

### Apple token revocation — deferred with Apple Sign-In

Apple requires in-app account deletion when the app supports account creation. If Sign in with Apple is offered, its associated user tokens must also be revoked when the account is deleted. Because Apple Sign-In is deferred, this token-revocation integration is not on the current launch critical path. Revisit it before enabling Apple as a provider.

Official sources:
- https://developer.apple.com/app-store/review/guidelines/ (Guideline 5.1.1(v))
- https://developer.apple.com/news/?id=12m75xbj

### Google Play external account deletion path — missing

Google Play requires both an in-app deletion path and an external web resource through which a user can request deletion. The external URL must be entered in Play Console. The app's current route table includes `/privacy`, `/terms`, and `/grievance`, but no public account-deletion route; repository search found no dedicated external deletion page.

Official source: https://support.google.com/googleplay/android-developer/answer/10144311

**P1 launch blocker:** build a public, accessible deletion-request webpage and configure it in Play Console. It must authenticate/verify the requester, explain what will be deleted and what records may be retained, prevent unauthorized account deletion, and provide a clear request status/confirmation. The web request flow must use the same secure backend deletion process; do not accept an email address alone as authority to delete an account.

### Privacy policy and account-deletion alignment

Apple requires the privacy policy to explain collection, third-party sharing, retention/deletion, and how users revoke consent/request deletion. Google Play requires necessary retention practices to be clearly disclosed. The current policy and actual deletion implementation diverge as described above. Do not submit store privacy declarations or publish a revised retention statement until the actual retention design and legal basis are approved and implemented.

Google Play official source: https://support.google.com/googleplay/android-developer/answer/10144311


## Follow-up implementation — external account deletion request resource

Added public route `/delete-account` via `src/pages/AccountDeletionRequest.tsx` and registered it in `src/App.tsx`.

The page:
- Is publicly accessible and does not require an app session to view.
- Provides an email-based deletion request path using the existing support contact.
- Instructs users to send from their registered email and explains that ownership verification is required.
- Explicitly tells users not to send passwords, OTPs, or payment credentials.
- Explains that requests are not automatically actioned and that booking/payment/dispute/safety/legal retention needs review.
- Links signed-in users to the in-app profile deletion control.

**Safety limitation:** this is a request-intake page, not an automated deletion endpoint. The live deletion function currently conflicts with the approved evidence-retention design. Do not represent the page as an automated deletion workflow or enter its URL in Play Console until the deletion backend is corrected, support ownership-verification operations are documented, and the page is tested on the public production domain. The page is currently on an unmerged audit branch only.

### Apple token revocation — deferred

No Apple refresh-token custody or revoke-token integration is implemented. This remains a prerequisite before enabling Apple Sign-In, but it is not a current launch dependency while Apple is deferred. Never expose Apple private keys or refresh tokens in chat, browser logs, analytics, or source control.

### Validation status

- Static source review confirms `/delete-account` is a public route and the page links to the existing support email.
- No public production deployment or Play Console URL update was performed.
- No automated deletion request or account deletion was run.
- No Apple token was captured, stored, or revoked.
- CI/build status for the latest branch commit has not yet been confirmed.


## Follow-up audit correction — social registration consent gate (10 December 2026)

A focused review of the current customer and artist OAuth handlers found a P1 registration-control gap on the audit branch:

- Customer email/password sign-up requires the 18+ confirmation and privacy consent checkboxes and includes `age_confirmed`, `privacy_consent`, `terms_accepted`, and `consent_policy_version` in Auth user metadata.
- Customer Google/Facebook OAuth does not run equivalent checks or persist equivalent registration attestations. A first-time social account can therefore bypass the customer registration UI's age and privacy-consent gates.
- Artist OAuth checks the user's existing `artist` role before dashboard access, which must be preserved. Social identity must never grant an artist role.

This is documented in `docs/authentication-launch-gates-2026-12-10.md`. Do not ship social registration until the same registration requirements are enforced and an immutable, versioned server-side attestation is persisted. Do not treat editable user metadata or a client-only checkbox as authoritative legal evidence, and do not weaken RLS to implement the fix.

## Current branch verification correction

The audit branch is 19 commits ahead of `native-release-foundation-2026-12-06` in the last branch comparison, with no commits behind. A new documentation-only commit records the OAuth registration gate. The GitHub connector returned no workflow runs or status checks for that documentation commit; this is expected because the native workflow is path-filtered to code/configuration changes. The new authentication findings and the previously added bootstrap tests have not been executed in CI or locally.

No production provider settings, production migrations, Edge Functions, or live payment operations were changed.


## Follow-up — audit-branch account-deletion regression coverage (10 December 2026)

Updated `.github/workflows/database-evidence-tests.yml` so the isolated PostgreSQL evidence suite accepts pushes to the audit branch and checks out the triggering ref. This avoids accidentally testing the older release branch when validating audit-only changes.

Extended `scripts/test-account-deletion-evidence.sql` to assert:
- report evidence snapshots retain attachment metadata;
- new Auth users receive durable references through the signup trigger;
- inserted bookings stamp both customer and artist reference codes;
- inserted payments stamp both customer and artist reference codes.

The test fixture is an ephemeral PostgreSQL schema only. No production database was modified.

**Execution status:** GitHub's commit workflow-run lookup returned no runs for the latest test commit, and the connected GitHub integration exposes no workflow-dispatch action. Therefore the expanded SQL tests remain **not executed**. The previous passing database evidence workflow run predates these new assertions and does not verify them. A manual workflow dispatch or a subsequent push that triggers Actions is still required.


## Follow-up security review — account-deletion RPC ACL (10 December 2026)

A final review of the staged evidence migration found that its replacement `public.prepare_account_deletion(uuid)` explicitly revoked execution from PUBLIC and anon but did not explicitly revoke a possible direct authenticated grant on the pre-existing function. `CREATE OR REPLACE FUNCTION` preserves existing ACLs. The migration now explicitly revokes from PUBLIC, anon, and authenticated, then grants execution only to service_role. The existing regression assertion checks this boundary.

This is a staged migration correction only. It has not been applied to Tartspace production, and the expanded isolated PostgreSQL workflow still has no reported run for the latest audit commit.
