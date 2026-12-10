# RLS optimization and authorization-equivalence preparation — 10 December 2026

Target project: Tartspace `ufvabnxcpxhusbdgunmb`
Branch: `audit/native-release-readiness-2026-12-10`

This is a preparation document only. It does not contain an executable production migration and no production policies were changed.

## Live baseline

A read-only query of `pg_policies` and Supabase database advisor results was run on 10 December 2026.

- RLS is enabled on all 28 public tables returned by the catalog query.
- The performance advisor reports 16 policies with auth-function initialization-plan opportunities.
- It reports 13 multiple-permissive-policy combinations.
- The live policy definitions were inspected, including USING and WITH CHECK expressions.
- No policies were altered and no grants were changed.

Advisor documentation:
- [RLS init-plan guidance](https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select)
- [Multiple permissive policy lint](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies)

## A. Candidate init-plan-only rewrites

The following 16 policy names were returned by the live advisor:

| Table | Policy |
|---|---|
| admin_audit_log | admin_audit_log_admin_read |
| artist_availability | artist_availability_owner_read |
| artists | artists_admin_read |
| artists | artists_owner_read |
| featured_artists | featured_artists_admin_read |
| payments | payments_admin_read |
| payments | payments_participant_read |
| platform_settings | platform_settings_admin_insert |
| platform_settings | platform_settings_admin_update |
| portfolio_items | portfolio_admin_read |
| portfolio_items | portfolio_owner_delete |
| portfolio_items | portfolio_owner_insert_pending |
| portfolio_items | portfolio_owner_read |
| reels | reels_admin_read |
| reels | reels_owner_delete |
| reels | reels_owner_read |

The intended performance-only transformation is to evaluate auth context once per statement, e.g. replace direct `auth.uid()` calls with `(select auth.uid())`, without changing the surrounding boolean expression, subqueries, target roles, command, USING, or WITH CHECK semantics.

Important: some policies contain joins/EXISTS subqueries against `artists` or `user_roles`. Those subqueries and all ownership/status predicates must remain intact. This is not permission to simplify policy logic.

### Review caution

The advisor's count and the catalog query should be rechecked immediately before any migration is authored. Policies can change between audit and rollout. Use the current policy text, not this static list, as the migration source of truth.

## B. Multiple-permissive combinations — do not merge automatically

Live advisor reported these 13 combinations for authenticated users:

| Table | Command | Policies |
|---|---|---|
| artist_availability | SELECT | artist_availability_owner_read; artist_availability_public_select |
| artist_certifications | SELECT | artist_certifications_admin_read; artist_certifications_owner_read; artist_certifications_public_verified_read |
| artists | SELECT | artists_admin_read; artists_owner_read; artists_public_active_select |
| bookings | SELECT | bookings_admin_select; bookings_participant_select |
| consent_records | SELECT | consent_admin_read; consent_user_read_own |
| content_reports | SELECT | content_reports_admin_read; content_reports_read_own |
| featured_artists | SELECT | featured_artists_admin_read; featured_artists_public_active_read |
| payments | SELECT | payments_admin_read; payments_participant_read |
| portfolio_items | SELECT | portfolio_admin_read; portfolio_owner_read; portfolio_public_approved_select |
| profiles | SELECT | profiles_conversation_participant_read; profiles_select_own |
| reels | SELECT | reels_admin_read; reels_owner_read; reels_public_approved_select |
| reviews | SELECT | reviews_admin_read; reviews_customer_read_own; reviews_public_approved_read |
| reviews | UPDATE | reviews_admin_update; reviews_customer_update_pending |

Multiple permissive policies are OR-combined. Consolidation must preserve that exact OR behaviour for each role and command. In particular:
- Public access to active/approved content must not expose pending/unapproved content.
- Owner access must remain limited to the owner.
- Admin access must continue to require the admin role in `user_roles`.
- Booking and payment reads must preserve customer/artist participant checks.
- Profile conversation visibility must retain the block check.
- Review customer updates must remain restricted to pending reviews tied to the customer's completed booking; admin updates remain separate in authority.

Some policies have role arrays containing `anon,authenticated`; others are authenticated-only. A consolidated policy must preserve role scope, not just the expression.

## C. Authorization equivalence test matrix

Before and after a candidate migration, test each table/action under these identities:

| Identity | Expected authorization principle |
|---|---|
| anon | Only explicit public active/approved reads and explicitly allowed anonymous inserts |
| customer A | Own records and legitimate conversation counterpart data only |
| customer B | No access to customer A's private records |
| artist A | Own artist records and legitimate participant records only |
| artist B | No access to artist A's private records |
| admin | Admin-authorized reads/moderation only; no privilege escalation through policy overlap |
| service_role | Backend service access as currently granted; do not broaden client roles |

Specific regression cases:
1. Inactive artist profile is not publicly readable.
2. Active artist profile is public, but owner-only private fields remain protected by existing column/API design.
3. Pending portfolio/reel/certification is not public.
4. Approved portfolio/reel/certification is public only for an active artist.
5. Customer A cannot read customer B's bookings, payments, conversations, messages, reports, or consent records.
6. Artist A cannot read another artist's private bookings/payments/conversations.
7. Admin can read authorized moderation/audit data, but ordinary authenticated users cannot.
8. Blocked customer/artist pair cannot read or insert messages or see the conversation/profile through participant policies.
9. Customer can update only their own pending review while its booking is completed; cannot change review ownership, artist, booking, or approval status.
10. Customer cannot update admin-managed platform settings, report review fields, certification verification, or role assignments.
11. Consent insert requires own authenticated user ID, or the exact anonymous insert shape; no cross-user consent writes.
12. RLS remains enabled on all audited tables after migration.

## D. Candidate SQL test strategy

Use a disposable PostgreSQL 17 database with the exact policy-relevant schema, role names, auth.uid() shim, and fixture rows. Capture the authorization truth table for all identities/actions before the rewrite and assert identical results after the rewrite. Also run the Supabase advisor against the disposable schema.

Do not treat a SQL text comparison alone as proof of semantic equivalence. Test both SELECT visibility and INSERT/UPDATE/DELETE acceptance, including WITH CHECK failures.

The live project must not be used for test inserts or policy simulation. Production validation should remain read-only until a separately approved rollout window.

## E. Account deletion and evidence-retention regression plan

The live `prepare_account_deletion` implementation currently deletes messages/conversations and lacks the staged durable reference-map/evidence features. The test plan must be run only against a disposable database seeded with synthetic identities.

Required scenarios:
1. User with no bookings, payments, reports, or conversations: profile anonymized/deleted as designed and Auth account removal can complete.
2. User with future active booking: deletion is safely blocked or follows the explicitly approved cancellation workflow; no silent booking deletion.
3. User with completed booking/payment: financial rows remain linked to a unique `TART-##########` reference after personal identifiers are detached.
4. User who reported a message: report, immutable message snapshot, attachment metadata/hash, and audit trail survive deletion.
5. User whose message was reported by another user: reported evidence survives; unrelated unreported conversation content follows the approved deletion policy.
6. Artist user: artist profile is deactivated/anonymized; bookings and legally required records retain reference continuity.
7. Last admin: deletion is rejected.
8. Evidence retrieval: admin-only RPC, audited access, non-admin denial, no public bucket/object access.
9. Repeated deletion call: idempotent outcome; no duplicate reference assignment or lost evidence.
10. FK behaviour: verify every cascade/set-null/restrict action on the exact disposable schema.

Before a production migration is considered, reconcile the staged migration against the current live schema and verify all table/column names, FK dependencies, triggers, RLS, storage object handling, and Edge Function call order. No production deletion is an acceptable test.

## F. Current status and change control

- Live policy inspection: completed read-only.
- Candidate policy list: documented.
- Authorization matrix: prepared.
- Disposable PostgreSQL equivalence tests: not yet executed.
- Account deletion synthetic regression plan: prepared.
- Existing disposable PostgreSQL evidence test extended with active-booking and last-admin deletion guard cases in `scripts/test-account-deletion-evidence.sql`; these new cases have not yet been executed.
- Production migration: not created/applied by this document.
- Production policies/data/functions/secrets: unchanged.

Any production RLS migration or account-deletion migration requires explicit owner approval. Do not merge this audit branch or apply changes to the release branch without approval.
