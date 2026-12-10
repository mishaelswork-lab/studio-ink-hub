# Live auth, consultation and migration-gap review — 10 December 2026

## Scope
Read-only inspection of the production Tartspace database (`ufvabnxcpxhusbdgunmb`) and audit-branch source. No production writes, migrations, deployments, or user-data reads.

## Confirmed production/source mismatch: consultation start
- Current source `src/pages/StartConsultation.tsx` calls `supabase.rpc("start_artist_conversation", { p_artist_id, p_brief })`.
- The live database does **not** contain `public.start_artist_conversation(uuid,text)`.
- The live database does contain `public.start_consultation(uuid,text,jsonb)`, a SQL wrapper around `private.start_consultation`.
- The source migration `20261205170500_start_artist_conversation.sql` creates the RPC expected by the current page. It is not recorded in the live `supabase_migrations.schema_migrations` table.
- The live migration history query returned `20261205120719` as its newest applied version; the expected consultation RPC migration is timestamped `20261205170500`. This explains the mismatch: the app source has advanced beyond the live database migration state.
- The new RPC is not a trivial alias. It atomically creates a design request and conversation, checks active/available artist, self-conversation and block restrictions, applies free-chat membership limits, and increments chat count. Do not replace it with an alias to the older function without validating those business rules.

## Auth trigger and registration evidence
- Source migration `20261205150000_create_profile_and_customer_role_on_signup.sql` defines `public.handle_new_user()` and an `AFTER INSERT ON auth.users` trigger to create profiles/customer roles and write signup age/privacy/Terms consent records from Auth metadata.
- A direct production catalog query for non-internal triggers on `auth.users` returned no rows. Treat the live trigger's absence as a high-confidence finding requiring a dashboard/SQL cross-check before any migration is proposed; the current read-only SQL connector did not expose a trigger row.
- Production `consent_records` grants authenticated users INSERT and SELECT (own-row RLS), and anonymous users INSERT for anonymous analytics consent. This is the existing analytics-consent path, not a safe immutable registration-attestation mechanism.
- The signup trigger migration is newer than the latest recorded migration version above; it is therefore not recorded as applied in the live migration history.
- The current social OAuth flow still does not establish a trusted registration attestation. Do not treat editable Auth user metadata or client-side state as proof.

## Critical backend registration gates
- The current `create_booking_hold` function checks that the authenticated profile exists and is not deletion-pending, but it does not check a versioned age/privacy/Terms attestation.
- The current source `StartConsultation.tsx` calls the RPC above directly. The staged `start_artist_conversation` migration checks authentication, artist availability, blocks and chat quota, but has no pending-registration/consent gate.
- Therefore a future pending-registration design must be enforced inside every relevant privileged function and RLS policy, not merely the client route. Candidate protected actions include consultation start, booking holds, payment initiation, messaging, artist application submission and account-sensitive reads.
- The existing artist login role check remains essential: OAuth must never create or imply the artist role.

## GitHub Actions execution blocker
- The account-deletion/evidence workflow now declares both `workflow_dispatch` and push triggers for the audit and release branches with path filters.
- GitHub reports no push workflow runs for the relevant latest test commits, and the connector exposes no workflow-dispatch action. The commit's combined status is empty, not a pass.
- The SECURITY DEFINER and Razorpay workflows still target only the release branch, so audit-branch-only changes to those tests will not trigger them.
- Do not infer that tests ran from the presence of workflow YAML. Owner action may be needed to enable Actions / manually run the workflow in GitHub UI, or use a credential with Actions write permission. No test has been claimed as passing on these unexecuted latest changes.

## Release implications and next safe actions
1. Treat the consultation RPC mismatch as a P1 launch blocker until the required migration is safely applied to an isolated disposable database and later approved/applied in production.
2. Reconcile all source migrations newer than the latest live migration version against the production migration history. Do not batch-apply them blindly: review dependencies, schema drift and the explicit owner approval boundary.
3. Validate the actual auth trigger in Supabase SQL editor/dashboard before designing the pending-registration gate. Then design an append-only server-side registration attestation and test bypass attempts.
4. Add pending-registration checks to all critical backend functions and policies in an additive migration, with customer/artist/admin and direct-RPC tests.
5. Enable or manually dispatch GitHub Actions from the repository UI/authorized Actions credential so the latest regression suites actually execute.

## Status
- Verified: source RPC call, expected migration definition, live RPC absence, live legacy RPC presence, latest recorded migration version, production consent-record grants/policies, no workflow run returned for the latest test commit.
- Not tested: live user consultation request, physical-device OAuth, complete current Auth-trigger behavior, all pending migrations replayed against an isolated full schema.
- No production migration or deployment was applied.
