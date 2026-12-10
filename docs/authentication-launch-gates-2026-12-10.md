# Authentication launch gates — 10 December 2026

## Product decision
- Google is the primary social sign-in provider.
- Facebook (Meta) is the secondary social sign-in provider.
- Apple Sign-In is deferred and is not a launch dependency.
- This decision is staged on `audit/native-release-readiness-2026-12-10`; it has not been merged or deployed.

## Current implementation observations
- Customer web Google OAuth uses the Lovable auth broker.
- Customer web Facebook OAuth calls Supabase Auth directly.
- Native Google and Facebook OAuth both use the shared PKCE/deep-link implementation and Supabase Auth.
- Artist web OAuth follows the same split: Google via Lovable broker, Facebook directly via Supabase.
- Artist login checks for the authenticated user's `artist` role before allowing access to the artist dashboard. Keep this server/RLS-backed authorization check; an OAuth identity alone must never grant artist privileges.
- The app's public deep-link callback is `com.tart://auth/callback`.

## P1 launch blocker: social sign-up consent and age attestation
The customer email/password sign-up handler requires age confirmation and privacy consent, and includes `age_confirmed`, `privacy_consent`, `terms_accepted`, and `consent_policy_version` in signup metadata on the audit branch. The social OAuth handler does not perform equivalent checks or persist equivalent registration attestations. A new customer can therefore create an account through Google or Facebook without completing the UI's 18+ and privacy-consent gates.

Do not treat client-only checkboxes as authoritative legal evidence. The release fix must:
1. Present the same 18+ confirmation, privacy notice/consent, and Terms acceptance before a new social account is created.
2. Distinguish first-time registration from sign-in so existing users are not forced to re-consent on every login.
3. Persist an immutable, versioned server-side registration attestation tied to the authenticated user and timestamp, with a clear policy-version reference.
4. Ensure backend booking/artist onboarding eligibility checks cannot be bypassed by calling Supabase APIs directly.
5. Avoid trusting arbitrary user-editable metadata as the sole proof of consent or age.
6. Add automated tests for Google and Facebook first-time sign-up, returning sign-in, missing consent, under-18 rejection, and tampered client state.
7. Preserve the existing analytics-cookie consent mechanism separately; it is not a substitute for account-registration privacy consent.

Implementation requires a small, explicit design of the server-side attestation path (e.g. a narrowly scoped authenticated RPC/Edge Function plus policy checks) before changing the production schema. Do not add a permissive insert policy or weaken RLS to make the flow work.

## Provider configuration and end-to-end verification
- Verify Google and Facebook providers are enabled in the correct Supabase project only: `ufvabnxcpxhusbdgunmb` (Tartspace).
- Confirm provider client IDs/secrets are configured in the provider dashboard and callback allowlists are exact. Never put secrets in source control or chat.
- Confirm Lovable's Google broker redirect/callback configuration separately from Supabase's native OAuth callback configuration.
- Exercise both providers on web, Android, and iOS with test accounts; verify warm/cold deep links, PKCE state, session persistence, logout, role routing, and account-linking/duplicate-email behavior.
- Do not claim provider configuration or device OAuth is verified until those tests have actually passed.

## Release gate
No production provider settings, migrations, deployments, or release changes are authorized by this note. The audit branch remains unmerged pending review and verification.
