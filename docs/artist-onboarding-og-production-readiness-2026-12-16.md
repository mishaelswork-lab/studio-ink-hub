# Artist onboarding and OG production-readiness package
**Prepared:** 16 December 2026  
**Target:** Tartspace Supabase project `ufvabnxcpxhusbdgunmb`  
**Status:** Review package only — no production changes authorised or performed.

## 1. Executive decision

The branch implementation and isolated PostgreSQL tests are ready for a staging rehearsal, but **not ready for production deployment**. Live Tartspace is missing the database schema and two Edge Functions required by the current UI. More importantly, the live migration history and repository migration backlog are not aligned for a safe one-click rollout.

Do not run `supabase db push` against production at this stage. The CLI would attempt every pending migration, not just the three artist/OG migrations, including unrelated booking, payment/refund, account-evidence and security changes.

## 2. Verified live state

Read-only inspection of project `ufvabnxcpxhusbdgunmb` confirmed:

- `public.artists` has no `state` or `og_state_rank` columns.
- `public.artist_state_og_counters` is absent.
- `public.artist_set_state(text)` and `public.artist_resubmit_application()` are absent.
- Live `admin_review_artist(uuid,text,text)` exists, but its current implementation checks only portfolio row count; it does not require two distinct image URLs.
- Live `portfolio_items` has `caption` but no `moderation_status`.
- `public.admin_review_portfolio_item(uuid,text,text)` is absent.
- The only deployed Edge Functions observed in the project are `create-razorpay-order` and `verify-razorpay-payment`.
- The current Admin Panel calls `admin-artist-review-media`; that function is not deployed.
- The current Admin Add Artist flow calls `admin-add-artist`; that function is not deployed.
- The live `artists` table has the base fields used by the Add Artist function (name, user_id, studio_name, specialty, bio, hourly_rate, experience_years, status and available), but lacks the state field until the OG migration is applied.

## 3. Branch changes and isolated verification

Relevant migrations, in repository timestamp order:

1. `20261205170000_artist_state_og_allocation_and_resubmit.sql`
   - Adds canonical Indian state/UT and permanent per-state rank.
   - Uses a database trigger and atomic per-state upsert counter.
   - Revokes direct client access to the counter.
   - Prevents changing a state/rank once a rank has been assigned.
   - Adds authenticated artist-only state selection and resubmission RPCs.
2. `20261205174000_require_distinct_artist_approval_photos.sql`
   - Replaces the admin approval RPC to require at least two distinct, non-empty image URLs.
   - Does not count videos or duplicate URLs.
   - Keeps approved artists unavailable by default and writes an admin audit record.
3. `20261205200000_admin_portfolio_item_moderation.sql`
   - Adds a constrained moderation status.
   - Adds admin-only, audited approval/rejection for new items from active artists.
   - Keeps new portfolio media pending until approved.

Related Edge Functions:
- `admin-add-artist`: requires an authenticated admin, creates an auth user, assigns the artist role, creates a pending profile and returns its allocated state rank.
- `admin-artist-review-media`: authenticates the caller and checks the admin role before returning short-lived signed URLs for private portfolio media.

Isolated PostgreSQL 17 workflows passed:
- OG allocation boundary, state isolation, immutability and deletion/non-reuse tests: run [49739505092](https://github.com/mishaelswork-lab/studio-ink-hub/actions/runs/49739505092).
- Distinct-photo approval, rejection, admin-only moderation and audit tests: run [49739505098](https://github.com/mishaelswork-lab/studio-ink-hub/actions/runs/49739505098).
- Main ArtSpace CI: run [49739505118](https://github.com/mishaelswork-lab/studio-ink-hub/actions/runs/49739505118).

These are isolated test results, not production migration or end-to-end account-creation tests.

## 4. Migration-history blocker

The live migration history was previously read as ending at `20261205120719`. Repository migrations after that point include, at minimum:

- `20261205150000_create_profile_and_customer_role_on_signup.sql`
- `20261205160000_admin_design_visibility_rpcs.sql`
- `20261205170000_artist_state_og_allocation_and_resubmit.sql`
- `20261205170500_start_artist_conversation.sql`
- `20261205171000_conversation_peer_blocking.sql`
- `20261205172000_keep_blocked_conversation_shell_visible.sql`
- `20261205173000_guard_message_read_receipt_updates.sql`
- `20261205174000_require_distinct_artist_approval_photos.sql`
- `20261205180000_require_artist_available_for_booking_holds.sql`
- `20261205190000_admin_featured_and_reel_moderation.sql`
- `20261205200000_admin_portfolio_item_moderation.sql`
- `20261208190000_guard_razorpay_booking_capture.sql`
- `20261209120000_user_references_and_message_evidence.sql`
- `20261209140000_service_only_rls_policies.sql`
- `20261209150000_harden_security_definer_permissions.sql`
- `20261213100000_artist_response_window_and_refund_outbox.sql`
- `20261213120000_content_reports_insert_column_grants.sql`

This list must be re-queried immediately before any rollout. It is not safe to mark missing migrations as applied without proving their SQL effects already exist. It is also unsafe to blindly apply all pending migrations because the list contains payment/refund and account-evidence changes outside this approval scope.

**Required first step:** create a disposable database from the exact production baseline/schema and replay the full pending migration sequence in timestamp order. Resolve every failure and review every unrelated migration. Then decide whether to establish a reconciled baseline or use a reviewed, explicit selective migration plan. No migration-history repair on production without a separately approved plan.

## 5. Confirmed OG allocation semantics and state badge art direction

Owner confirmed on 16 December 2026:

- OG rank is determined by **original artist account signup time within each verified Indian state/UT**, not state-selection time.
- Each state/UT has an independent cap of 150 permanent OG badges; rank 151 onward does not qualify.
- Ordering uses the trusted server-written artist application/profile timestamp `artists.created_at`, with stable `artists.id` tie-breaker. An older customer account creation date must not count as an earlier artist signup.
- Deleting, suspending or deactivating an artist never releases or recycles a slot.
- Existing artists with missing or conflicting state evidence remain unranked pending verification. They must not be unfairly pushed behind newer artists because they verified later.
- State claims must not be inferred from IP, GPS, studio location, language, surname or unverified free text. State corrections need an audited admin process and safe re-ranking.
- Each state/UT receives its own friendly, non-political visual emblem based on a recognisable landmark, craft, architecture or nature motif. No political leaders, parties, slogans or political symbols. Emblems are creative proposals pending cultural review and original/licensed artwork.

**Important implementation finding:** the current branch migration `20261205170000_artist_state_og_allocation_and_resubmit.sql` allocates ranks when state is first supplied. That is incompatible with the confirmed historical-signup rule and must not be applied as-is. Replace it with a verified historical state-evidence inventory, deterministic per-state backfill ordered by `artists.created_at, artists.id`, and a safe allocator for new signups. The database must serialise per-state allocation before assigning the authoritative signup timestamp so concurrent requests cannot receive ranks in an order that contradicts their timestamps. Late verification of a legacy artist must trigger controlled re-ranking by original signup time, not simply take the next counter slot.

See [state OG badge art direction](state-og-badge-art-direction.md) for the full 36-state/UT motif proposal and required backfill safeguards.

## 6. Proposed rollout order — staging only

1. Freeze the candidate repair-branch commit and record its SHA.
2. Export a schema-only snapshot and a protected backup of production data; never copy real user data into an unsecured test environment.
3. Reconcile migration history against actual schema and function definitions.
4. Replay all pending migrations on a disposable production-baseline database. Review payment, account deletion, RLS and booking migrations independently.
5. Run OG, artist approval, portfolio moderation, existing RLS/security and booking regression suites.
6. Deploy the two Edge Functions to a staging project only after confirming their expected table columns and storage bucket policies.
7. Test end-to-end using synthetic accounts: admin creates pending artist; state/rank assigned; artist uploads two distinct photos; admin sees private signed media; approval activates artist but leaves availability off; new portfolio item stays pending until admin approval; rejection reasons and audit logs are recorded; non-admin requests are denied.
8. Confirm existing artists can select a state once, cannot change it, and receive exactly one rank under concurrent requests.
9. Obtain explicit owner approval for a separate production rollout, including the precise migration list, Edge Function versions, rollback strategy and maintenance window.

## 7. Production safeguards

- Never expose the service-role key to the client or logs.
- Keep artist approval and portfolio moderation server-side and admin-only.
- Do not expose pending portfolio media publicly; signed URLs should remain short-lived.
- Keep OG counter access restricted to service role and trigger execution.
- Preserve existing admin audit records.
- Do not auto-approve an artist merely because an account was created.
- Do not set artist availability to true during approval.
- Do not create a second artist profile if a prior attempt partially created the auth user or role; the current Add Artist function's rollback path and duplicate-email behaviour require staging fault-injection tests.
- No live changes, Edge Function deployments, secret changes or account creation are included in this package.

## 8. Owner decisions required before production

1. Confirm whether OG rank means first 150 artists by historical account/profile creation time per state, or first 150 artists who select/verify that state after rollout. This affects fairness for existing artists.
2. Approve the reconciled migration plan only after the complete pending sequence is reviewed and staged.
3. Approve deployment of the two named Edge Functions only after end-to-end staging tests pass.

Until those are resolved, keep OG badges and artist review marked as branch-ready/tested but **not live**.
