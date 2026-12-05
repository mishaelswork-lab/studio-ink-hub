# Design publication security — Tartspace

**Verified target:** Supabase project `ufvabnxcpxhusbdgunmb` (Tartspace).  
**Canonical live table:** `public.designs`.  
**Important:** Older repository notes and Drizzle migration files referring to `daily_designs` describe a different/legacy schema. The live Tartspace database has no `public.daily_designs` table. Do not apply those legacy instructions to Tartspace.

## Live schema observed

The current `public.designs` table contains:
- `id`
- `title`
- `description`
- `image_url`
- `style`
- `placement`
- `artist_id`
- `created_at`
- `is_public`

The live database currently has **zero public design rows**. This is a content-seeding task, not evidence that the query is broken.

## Publication access

- Public discovery reads `designs` where `is_public = true`.
- Anonymous users cannot insert or update designs.
- Admin unpublishing is performed through the audited `admin_moderate_design` database function.
- The `DesignVisibilityPanel` uses the canonical `designs` table.
- User reports are recorded in `content_reports` with `content_type = 'design'`; the legacy `design_reports` table does not exist.

## Current application behavior

- Discover, Favorites and Profile read public designs from `public.designs`.
- If no public designs exist, the Discover page shows an empty state and links to artist discovery.
- The previous `daily_designs`/Pinterest refresh action is not part of the live Tartspace schema and must not be deployed.
- No scraping or third-party image import should be enabled without rights and source validation.

## Verification

Use the read-only script:

```sql
scripts/verify-design-publication.sql
```

It reports the live schema, public/unpublished row counts, grants, RLS policies and the admin moderation function. It does not insert or modify production data.

The broader discovery/RLS verification is in `scripts/verify-discovery-security.sql`.

## Outstanding launch work

1. Seed the gallery with original or properly licensed designs.
2. Provide an admin-only creation/upload workflow if administrators need to curate designs directly.
3. Keep all public reads restricted to `is_public = true`.
4. Keep moderation and unpublishing server-side and audited.
