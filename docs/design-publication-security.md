# Design publication security verification

## Applied change
- Migration: `drizzle/migrations/0006_design_publication_controls.sql`.
- Added `daily_designs.published` (required, default `false`) and `active` (required, default `true`). Backfilled the existing 89 designs to `published=true, active=true`.
- Altered `Designs viewable by everyone`: SELECT for `anon` and `authenticated` now requires `published=true AND active=true`.
- Added `Admins manage discovery designs`: authenticated administrators retain full read/write access through the existing server-side role helper, with matching write checks.
- Preserved the service-role policy. Explicit grants support public reads and admin management; non-admin writes remain denied by row policies.
- Added `audit_design_changes`, using the existing protected `log_table_change` trigger function, to record design changes and their actor.
- Added admin Discovery Designs controls for publication and activation. Public discovery explicitly filters both fields, including when an admin browses it.
- Design-report removal now hides designs rather than deleting them, preserving reports and saved references.
- No bucket configuration, playback rules, payment code, other findings, or deployed functions changed.

## Dependencies and regression safeguards
- Existing Pinterest imports omit visibility fields. New rows default private; conflict updates preserve existing visibility. Rollback-only checks exercised the same omitted-field conflict behavior.
- Public discovery, saved-design reads and profile design reads remain subject to database visibility. Admin management uses a separate, user-scoped query cache.
- Reversal must use a new migration to change policies/defaults; retain added columns and existing data. Do not reverse by deleting designs or editing applied migration history.

## Verification
- Automatic preview build: `build OK` after correcting a typed update payload. No manual production build performed.
- Command: `bunx vitest run src/test/discovery-security.test.ts src/test/selected-security.test.ts src/test/rls.test.ts src/test/artist-publication.test.ts src/test/artist-og.test.ts --maxWorkers=2`.
- Result: **134 passed, 4 credential-gated payment tests skipped**.
- `scripts/verify-design-publication.sql`: rollback-only checks passed for new-import defaults, all four visibility combinations, guest/customer/artist reads, non-admin publication denial, admin full reads/publishing/deactivation, actor-bound audit, and import preservation.
- Browser: anonymous discovery displays 30 designs; signed-in customer discovery displays 89. Profile, homepage and studios rendered; reel playback advanced for both sessions; no page errors observed.
- Admin/artist permissions were verified using real database roles, not signed-in admin/artist browser sessions. Temporary-account creation was declined, so the admin publishing controls were **not exercised end-to-end in the browser**.
- Storage listing-denial tests passed. Real storage playback/upload/upsert checks from the preceding migration were not repeated; storage policies were unchanged.
- Cleanup readback: 89 designs, all public; zero temporary designs or test audit records.
- Fresh basic security scan: **no findings**. The design finding is no longer active; the management tool confirmed this. No new deep scan started for this focused fix.

## Remaining active deep-scan findings (unchanged)
- **Error:** `lov_finding_40e7689289677f36` — caller-controlled referral discounts can create free bookings.
- **Error:** `lov_finding_bd77e498189b2b2c` — artists can inflate their public rating.
- **Warning:** `lov_finding_491551766e12f910` — callers can query another user's role.
- **Warning:** `lov_finding_9aae97ab23bc59d6` — callers can query others' block relationships.
- **Warning:** `lov_finding_bee663c0809e3947` — submitted assistant-role history can steer AI chat.

No publishing, function deployment, real charge/refund, or destructive production operation occurred.