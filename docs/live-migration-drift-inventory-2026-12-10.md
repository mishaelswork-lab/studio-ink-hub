# Tartspace live migration drift inventory — 2026-12-10

## Scope and safety

Target verified: Supabase project `ufvabnxcpxhusbdgunmb` (Tartspace).
Compared the audit branch `audit/native-release-readiness-2026-12-10` migration directory with the live Supabase migration ledger and read-only catalog inspection.

**No DDL, migration, data write, deployment, or production change was performed.**

## Baseline

- Latest migration recorded in live `supabase_migrations.schema_migrations`: `20261205120719` (`update_artspace_payment_prices_20261205`).
- Audit branch contains 15 later migration files (listed below).
- Absence from the migration ledger does **not** prove the corresponding schema change is absent. Live function definitions show several later changes already exist, likely through manual changes or untracked application.
- Therefore, do not run these 15 files as a batch and do not use `migration repair` to mark them applied without an exact schema equivalence review.

## Later migration inventory

| Version | Migration | Read-only reconciliation |
|---|---|---|
| 20261205150000 | create_profile_and_customer_role_on_signup | **Unverified / high priority.** `handle_new_user()` and an `auth.users` trigger were not returned by the catalog query. Earlier catalog visibility was limited; verify directly in Supabase SQL editor/dashboard before concluding trigger absence. Signup profile/role/consent path is a launch-critical dependency. |
| 20261205160000 | admin_design_visibility_rpcs | **Not fully reconciled.** Check function definitions, grants, design table columns and audit behavior before replay. |
| 20261205170000 | artist_state_og_allocation_and_resubmit | **Not fully reconciled.** Verify state column, counter table, trigger, unique rank constraint, atomic allocation, and resubmit RPC as one unit. OG allocation must remain database-enforced and atomic. |
| 20261205170500 | start_artist_conversation | **Confirmed missing live RPC.** Source calls `public.start_artist_conversation(uuid,text)`; live DB instead has `public.start_consultation(uuid,text,jsonb)`. This is a likely broken consultation-start journey. The migration contains quota, artist availability, block and paired record-creation rules; do not replace with a simple alias. |
| 20261205171000 | conversation_peer_blocking | **Not fully reconciled.** Check both peer-block RPCs and exact authorization/locking semantics. |
| 20261205172000 | keep_blocked_conversation_shell_visible | **Not fully reconciled.** Verify current conversation participant SELECT policy semantics before changing it. |
| 20261205173000 | guard_message_read_receipt_updates | **Not fully reconciled.** Verify trigger and recipient-only UPDATE policy; avoid overwriting any newer live policy. |
| 20261205174000 | require_distinct_artist_approval_photos | **Live function differs materially.** Live `admin_review_artist` requires at least two portfolio items, but its returned definition does not verify distinct approval photos. The migration must be compared line-by-line before replacement. |
| 20261205180000 | require_artist_available_for_booking_holds | **Live function already has substantial availability validation.** It checks active artist, weekly availability, exceptions and overlaps. Verify whether the migration adds a separate `available` gate and compare locking/booking semantics before replay. |
| 20261205190000 | admin_featured_and_reel_moderation | **Not fully reconciled.** Check both RPC definitions, audit logging, grants and featured/reel schema. |
| 20261205200000 | admin_portfolio_item_moderation | **Not fully reconciled.** Check added portfolio moderation columns/defaults, backfill, admin RPC and policies. |
| 20261208190000 | guard_razorpay_booking_capture | **Live finalizer exists but is not ledger-recorded.** Its live definition is service-role guarded and has payment row locking, attribution checks and payment-type handling. Exact comparison against staged migration is still required; do not overwrite or mark applied based on name alone. |
| 20261209120000 | user_references_and_message_evidence | **Known absent/incomplete live capability.** Prior live inspection found no durable user-reference map/ref columns and the live deletion function deletes conversations/messages rather than preserving report evidence. Migration snapshots metadata but does not copy binary attachments. Not production-ready until evidence storage, legal retention and FK behavior are resolved. |
| 20261209140000 | service_only_rls_policies | **Defense-in-depth candidate.** Live RLS is enabled and no client grants/policies were found for the four target tables; migration adds explicit service-only deny-client policies. Verify exact live grants/policies before applying. |
| 20261209150000 | harden_security_definer_permissions | **Previously verified in isolation, not applied live.** ACL regression tests passed for 13 signatures. Recheck live ACLs and callers immediately before any eventual migration. |

## Confirmed live function observations

Read-only catalog returned live definitions for:
- `public.admin_review_artist(uuid,text,text)`: SECURITY DEFINER, admin-role check, locks artist, requires two portfolio items, audits decision; no distinct-photo check in returned body.
- `public.create_booking_hold(...)`: SECURITY DEFINER; checks deletion-pending profile, active artist, self-booking/block restrictions, idempotency, weekly hours/exceptions and overlapping bookings.
- `public.finalize_razorpay_payment(uuid,text,text)`: SECURITY DEFINER with explicit service-role claim check, payment row lock, provider/payment attribution, and booking/membership/featured handling.
- `public.artist_resubmit_application()`: SECURITY DEFINER and own-artist ownership/status checks.
- `public.prepare_account_deletion(uuid)`: live implementation deletes conversations/messages and clears booking/payment customer IDs; it does not preserve reported message evidence or durable reference continuity.

The query did not return `handle_new_user()` or an `auth.users` trigger. Treat this as a high-priority verification gap, not conclusive proof, because catalog visibility for Auth internals can vary by query role/connector.

## Safest next sequence

1. Confirm Auth signup trigger and `handle_new_user()` using Supabase SQL Editor with an owner-level read-only query.
2. Reconcile all 15 migrations against live schema one-by-one, including exact function definitions, triggers, constraints, policies, grants and data backfills. Record each as missing, equivalent-but-untracked, partially applied, or conflicting.
3. Fix the missing consultation RPC in source/database design, preserving quota, block, availability and atomicity behavior; add integration tests before proposing production rollout.
4. Resolve the signup trigger and social-registration attestation design before enabling Google/Facebook signup in production.
5. Keep payment, account-deletion/evidence, RLS and SECURITY DEFINER migrations behind independent verification and owner approval.
6. Only after schema equivalence is proven, prepare a reviewed migration repair/apply plan. Never mark ledger entries applied merely to silence drift.

## Verification status

- **Verified:** live migration ledger baseline; 15 newer source migration files; live definitions for the functions listed above; missing `start_artist_conversation(uuid,text)` RPC.
- **Not tested:** replay of all 15 migrations in isolated PostgreSQL; exact full-schema diff; real customer/artist/admin journeys against a migration-reconciled database.
- **Not performed:** production migrations, production data changes, deployments, payments, branch merge.
- **Owner action eventually required:** direct dashboard/SQL-editor confirmation of Auth trigger visibility if connector catalog remains inconclusive; separate approval before any production migration.
