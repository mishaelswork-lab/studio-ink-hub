# SECURITY DEFINER and caller audit — 9 December 2026

Target database: Tartspace project ufvabnxcpxhusbdgunmb.
Repository branch: native-release-foundation-2026-12-06.
Scope: 13 public SECURITY DEFINER functions callable by authenticated, plus observed frontend/database callers.

## Permission model

- Administrative review/moderation/audit operations are admin-only.
- Artist operations are restricted to the artist row or booking owned by auth.uid().
- Customer booking creation is restricted to the authenticated customer and an active, bookable artist.
- Block operations affect only the caller's own block relationship.
- Role checks must not allow a caller to query another user's role.
- No production migration was applied during this audit.

## Function-by-function findings

| Function | Observed caller | Authorization / data boundary | Audit result |
|---|---|---|---|
| admin_review_artist | src/pages/AdminPanel.tsx | Requires user_roles.role='admin'; locks target artist; validates decision, portfolio count, and writes audit log | Found self-review gap. Migration now rejects review when target artist user_id=auth.uid(). |
| admin_review_reel | src/pages/AdminPanel.tsx | Requires admin via has_role; locks target reel; validates moderation state and audits | Found self-moderation gap. Migration now rejects moderation of a reel owned by the acting admin's artist profile. |
| admin_write_audit | src/pages/AdminPanel.tsx | Requires admin via has_role; inserts actor as auth.uid() | Admin-only guard present. Admin can choose event metadata; audit consumers must treat metadata as admin-supplied, not independently verified evidence. |
| artist_confirm_booking | src/pages/ArtistDashboard.tsx | Requires an active artist whose user_id=auth.uid(); booking must be pending and cover charge paid | Ownership and state checks present. |
| artist_replace_weekly_availability | src/pages/ArtistDashboard.tsx | Resolves artist using artists.user_id=auth.uid() and locks row; validates schedule shape/times | Own-artist boundary present. It does not require active approval, allowing pending artists to prepare availability. Confirm product behavior before tightening. |
| artist_resubmit_application | src/pages/ArtistProfileEditor.tsx | Resolves and locks only caller's artist; requires suspended status and minimum portfolio count | Own-artist boundary present. |
| artist_set_availability | src/pages/ArtistProfileEditor.tsx | Resolves and locks only caller's artist; requires active status and two approved portfolio items before enabling | Own-artist and approval checks present. |
| artist_update_own_profile | src/pages/ArtistProfileEditor.tsx | Resolves caller's artist row; validates editable fields and avatar reference | Own-artist boundary present. Does not update user_id, role, approval status or admin fields. |
| create_booking_hold | src/pages/BookingPage.tsx | Requires auth; locks caller profile; requires active artist; prevents self-booking; checks blocks, availability, idempotency and overlap | Customer-owned booking creation boundary present. |
| get_my_artist_profile | No direct frontend call found in inspected source files; introduced by migration 20261127153000_protect_artist_owner_identifier_and_add_self_profile_rpc.sql | Returns only artist row with user_id=auth.uid() | Own-row read boundary present. Verify whether a dynamic/legacy client still needs it before considering removal. |
| has_role | Database RLS policies and triggers; called internally by admin RPCs | Returns true only when p_user_id=auth.uid() and that user has the requested role | Prevents role enumeration for another user. It is a self-role predicate, not a general admin-check helper for arbitrary IDs. |
| is_artist_blocked | No direct frontend call found in inspected source files | Reads only whether caller has blocked the target artist; requires authentication | Caller-scoped block lookup. No cross-user block-list read. |
| toggle_artist_block | No direct frontend RPC call found in inspected source files; src/hooks/useBlock.ts is the relevant UI hook but uses a separate implementation | Creates/deletes only (auth.uid(), target artist user) relationship; rejects blocking own profile | Function enforces caller ownership. Confirm UI migration/caller strategy before removing or changing. |

## Grants

Live proacl inspection showed the 13 functions currently list authenticated, service_role, and postgres; no PUBLIC or anon execute grant appeared. The additive migration 20261209150000_harden_security_definer_permissions.sql makes the intended ACL explicit by revoking PUBLIC and anon, then granting authenticated and service_role.

The migration retains SECURITY DEFINER where functions need controlled access to protected rows or RLS-protected data. It does not grant authenticated users administrator privileges; each privileged function still checks the caller.

## Regression tests added

- scripts/test-security-definer-fixture.sql
- scripts/test-security-definer-permissions.sql
- .github/workflows/security-definer-tests.yml

The disposable PostgreSQL 17 tests exercise customer, artist and administrator identities against the five highest-risk functions: admin_review_artist, admin_review_reel, admin_write_audit, has_role, and toggle_artist_block. They verify non-admin denial, admin review of other users, admin self-review denial, self-role-only role lookup, and caller-scoped block behavior.

The separate service-only RLS test verifies restrictive deny policies on artist_leads, availability_exceptions, instagram_connections, and instagram_oauth_states.

## Remaining verification limitations

- The isolated role fixture is not a full replay of the live Tartspace schema. It validates the security contract for the critical admin/role/block functions, not every business-state branch of all 13 functions.
- Direct frontend callsites were found for eight functions. No direct callsite was found for get_my_artist_profile, is_artist_blocked, or toggle_artist_block in the inspected source files. has_role is heavily used by database policies/triggers.
- Browser tests with real customer, artist and admin accounts are still required.
- Do not deploy these migrations until the complete permission and payment regression package is reviewed and approved.


## Additional live RLS checks

- user_roles: authenticated has SELECT only, scoped to auth.uid(); no authenticated INSERT, UPDATE or DELETE grant was found. Role assignment is therefore not self-service through the table.
- admin_audit_log: authenticated SELECT policy is admin-only. The table's audit read policy does not expose records to ordinary customers/artists.
- user_blocks: SELECT, INSERT and DELETE policies are all scoped to blocker_id=auth.uid(). The frontend useBlock hook writes directly through these policies, and cannot create/delete another user's block relationships.


- [x] Expanded ACL regression test checks all 13 signatures: PUBLIC and anon denied; authenticated and service_role retained. Passed in GitHub Actions run 48251919669.
