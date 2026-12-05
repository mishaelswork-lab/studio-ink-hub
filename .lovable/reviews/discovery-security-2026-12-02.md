> **ARCHIVED — NOT AUTHORITATIVE FOR TARTSPACE.** This review predates verification against the live ArtSpace Supabase project and references a different/legacy environment and schema. Do not use its project references, table names, storage bucket names, or row counts for ArtSpace. The current source of truth is `docs/design-publication-security.md` and the read-only checks in `scripts/verify-discovery-security.sql` and `scripts/verify-design-publication.sql`.

# Public discovery security review — 2 December 2026

## Applied migration
`drizzle/migrations/0005_scope_featured_discovery_and_media_listing.sql`

- **Featured artists:** altered `Featured artists viewable by everyone` for `anon` and `authenticated`. Public rows require `active = true`, `expires_at IS NULL OR expires_at > now()`, and a linked artist with `application_status = 'approved'`, `available = true`, and at least two distinct non-null portfolio images. The existing `Admins manage featured artists` policy is unchanged and preserves full admin reads/writes.
- **Media listing:** altered `Reel videos are publicly accessible` to `authenticated` only, with `bucket_id = 'reels-videos' AND auth.uid() IS NOT NULL AND public.can_write_media(name)`. Existing ownership-checked upload/update/delete policies and consultation-media policies remain unchanged. This retains owner/admin SELECT required for media upserts and management, while denying anonymous and cross-owner listing.
- **Bucket:** remains public. Direct public URLs, portfolio images, and public reel playback are unchanged. Public URLs are intentionally not made confidential by object-listing restrictions.
- **Designs:** no change. Actual `daily_designs` columns are `id`, `external_id`, `image_url`, `thumb_url`, `source_url`, `photographer`, `description`, `fetched_at`. There are no publication/active fields. Neither Pinterest provenance nor fetch date is a valid substitute for publication status. Explicit visibility controls require the owner's answer before proceeding; no columns or statuses were invented.

## Dependencies and regressions inspected
- Discovery queries design records with the existing Pinterest source filter; Saved Ideas/Profile read designs by ID. None can distinguish publication or activity today.
- Studios queries active featured rows and filters against the shared public artist query. Homepage Featured Artists reads the shared public artist query directly, not the promotions table, and is unaffected by this policy change.
- Frontend media uploads use public URLs and owner-scoped paths; they do not list the bucket for public discovery. Owner SELECT is retained to avoid breaking profile-avatar upserts and existing media write operations.
- The current discovery Reels tab uses sample videos; there are zero approved database reels. Its playback alone would not prove public bucket delivery, so a temporary video was separately uploaded, played anonymously through the real public bucket URL in the existing reel player, and removed.

## Verification
- Preview's automatic build: **build OK**, including after edits. No manual Vite build/typecheck was run because the platform performs those automatically.
- `bunx vitest run src/test/discovery-security.test.ts src/test/selected-security.test.ts src/test/rls.test.ts src/test/artist-publication.test.ts src/test/artist-og.test.ts --maxWorkers=2`: **131 passed, 4 skipped**, five files passed. Skips are existing credential-gated payment tests.
- `scripts/verify-discovery-security.sql`: rollback-only database role checks passed for guest, customer, published artist, pending artist and administrator. Covered active/non-expiring, future-expiry, inactive, expired, pending and unavailable promotion cases; admin full reads/editing; owner/admin media reads; unrelated listing denial; existing design visibility and public bucket status. Initial fixture mapping failed before writes; corrected ownership mapping passed.
- Browser: anonymous and authenticated Profile/Studios/Discovery access; **30 guest designs / 89 authenticated designs**; sample reel time advanced; no page errors.
- Real storage browser flow: authenticated upload and upsert succeeded; owner listing succeeded; anonymous nested listing returned no files; anonymous real public storage video played; owner deletion succeeded. Screenshot inspected.
- Cleanup readback: **89 original designs, 0 promotions, 2 original media objects, 0 temporary artists or media**. No lasting test roles, profiles, promotions or audit entries from rollback-only tests.
- Signed-in artist/admin browser sessions were not exercised. Their permissions were verified using actual database role/identity contexts with non-empty rollback-only fixtures. Signed-in browser checks used the requester's existing customer account.

## Security scan
- Fresh quick database scan after migration: **1 Info finding**, no errors/warnings reported by that scan. Both featured/media findings are no longer detected; finding-management tool confirmed they are no longer active.
- Remaining: `lov_db_rls_tautology_permissive_v1_782bdfa4d8347c9e` — **Info**, `daily_designs` still has unrestricted SELECT. It is held open pending explicit publication/active controls, not ignored.
- Deep scan completed at 09:57:46 UTC. It started before edits per scanner requirements and scans previously saved code, so it must not be represented as certifying the final changes. Quick post-change scan and regression checks validate the applied policies; neither guarantees protection against every attack.
- Deep scan reported five findings outside this request's policy scope, left unchanged:
  - **Error:** `lov_finding_40e7689289677f36` — signed-in users can create free bookings using caller-controlled referral discounts.
  - **Error:** `lov_finding_bd77e498189b2b2c` — artists can inflate their public rating through profile updates.
  - **Warning:** `lov_finding_491551766e12f910` — callers can query another user's role via the role helper.
  - **Warning:** `lov_finding_9aae97ab23bc59d6` — callers can query whether two people blocked each other.
  - **Warning:** `lov_finding_bee663c0809e3947` — callers can submit assistant-role history to steer AI chat. This finding carries its older creation date and was included in the completed scan output.
- Supply-chain scan has no findings in its saved result, but that result is stale and was not refreshed by this task.

## Reversibility and release
Policy-only migration: no schema columns, records, grants, write policies or bucket settings removed. A separately authorized compensating migration can restore the original policy roles/predicates; that would reopen the findings, so it is not applied automatically. No app publishing, function deployment, real payment, or destructive operation was performed. Applied database changes affect the existing shared Cloud instance.