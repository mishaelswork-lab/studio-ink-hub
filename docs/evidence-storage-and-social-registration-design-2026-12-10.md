# Evidence storage and social-registration design review — 10 December 2026

## Scope and safety
Read-only inspection of the production Tartspace project `ufvabnxcpxhusbdgunmb` plus source review on `audit/native-release-readiness-2026-12-10`. No production writes, migrations, bucket changes, policy changes, deployments, or user-data reads were performed.

## Verified live storage findings
- The only Storage buckets returned by the live project are `portfolio-private` and `portfolio-reels`; both are private.
- `portfolio-private` accepts JPEG/PNG/WebP up to 5 MiB. `portfolio-reels` accepts MP4/QuickTime/WebM up to 100 MiB.
- Existing Storage object policies are scoped to authenticated owners and artist ownership. The profile avatar policies are scoped to the caller's own avatar object.
- There is no dedicated chat/message-attachment or moderation-evidence bucket in the live bucket inventory.
- The live `messages` table currently has zero rows, so attachment behavior cannot be validated against real message records.
- The live `messages` table stores an `attachments jsonb` column. No binary retention path is currently evidenced by the schema inspected.

## Verified deletion-flow mismatch
The live `public.prepare_account_deletion(uuid)` function deletes all messages and conversations involving the deleting customer or artist. It does not test for reported-message evidence and does not preserve reported conversations. The deployed `delete-account` Edge Function source comment claims reported conversations are retained and financial reference codes are preserved, but the live SQL function inspected does neither. The comment is therefore materially misleading and should be corrected when the function is safely replaced.

The audit-branch migration `20261209120000_user_references_and_message_evidence.sql` adds a private JSON snapshot of the complete reported conversation, including attachment JSON metadata/values. It does **not** copy attachment binary objects into an evidence-controlled bucket. Retaining an attachment URL or storage path is not equivalent to retaining the binary: the object may be deleted, become inaccessible, or expire. Do not describe this as complete media evidence retention.

## Recommended evidence architecture (staged design only)
1. Create a dedicated **private** bucket such as `moderation-evidence`; never make it public and never expose direct list/read access to customer or artist roles.
2. When a message is reported, a trusted server-side workflow should:
   - validate the report and participant relationship;
   - snapshot the message/conversation context and attachment metadata;
   - copy each referenced object server-to-server into a deterministic evidence object path;
   - compute and persist a SHA-256 digest, original object reference, copied object reference, byte size, MIME type, and capture timestamp;
   - atomically mark the evidence capture complete before deletion can proceed.
3. If any attachment copy or hash fails, fail the report-evidence transaction/workflow closed and leave the source objects/conversation untouched. Never silently downgrade a report to metadata-only retention.
4. Serve evidence only through a narrowly scoped admin Edge Function/RPC that checks the current admin role, records every view/download in `admin_audit_log`, and returns a short-lived signed URL. No direct authenticated Storage SELECT policy for the evidence bucket.
5. Account deletion should preserve a reported conversation only when a complete evidence package is present. Unreported conversations may follow the approved deletion policy. The Auth user should not be deleted if evidence capture is incomplete.
6. Add automated tests for owner isolation, cross-user access denial, unauthenticated access denial, non-admin denial, signed URL expiry, copy failure, hash mismatch, deletion race conditions, and retention-hold release.
7. Define retention duration, legal hold, appeal/dispute exceptions, and secure purge procedure with legal counsel before enabling evidence retention. Avoid indefinite retention by default.

## Social registration: current blocker and safe design
The audit-branch customer login page enforces 18+ confirmation, privacy consent, and Terms acceptance for email/password signup. Google/Facebook OAuth does not enforce or persist equivalent registration attestation. The artist page correctly checks the existing `artist` role after OAuth; preserve that check.

A UI checkbox alone is insufficient. Standard Supabase OAuth creates/authenticates the identity before the app receives the callback, so a post-callback checkbox cannot truthfully guarantee consent occurred before the Auth identity was created. Recommended safe approach:
- New Auth identities start in a restricted/pending-registration state via a trusted Auth-user trigger (never from editable `user_metadata`).
- The app routes first-time users to a required registration-completion screen after Google/Facebook callback. Returning users with a valid attestation continue normally.
- A narrowly scoped Edge Function verifies the current JWT with `auth.getUser()`, validates an explicit 18+ declaration and the exact current privacy/Terms policy versions, and inserts an append-only server-side attestation with user ID, accepted flags, policy versions, timestamp, provider, and request metadata.
- Critical server-side actions (booking creation/payment initiation, artist application submission, messaging, and any personal-data access beyond the minimum needed to complete registration) must reject pending accounts. Enforce this in RLS and privileged functions, not only route guards.
- Attestation rows must not be client-editable or deletable. User metadata is not proof. Re-consent should append a new versioned event rather than overwrite history.
- Returning sign-in must not require repeating consent unless the policy version changes or consent is withdrawn.
- Tests must cover first-time Google/Facebook, returning users, no consent, under-18 rejection, forged client metadata, pending-account direct API calls, and concurrent callback/attestation attempts.

Before writing a migration, inspect all existing Auth triggers, relevant RLS policies, and every critical backend entry point; then build isolated database fixtures. No production schema changes are authorised by this design note.

## Status
- Verified: live bucket inventory/privacy, existing Storage policy shape, live deletion function behavior, zero live message rows, source comment mismatch, OAuth UI asymmetry.
- Not tested: attachment upload/download lifecycle, evidence copy/hash, signed URL delivery, physical-device social OAuth, provider dashboard configuration.
- Owner/legal input required before implementation: approved retention period and legal-hold/purge policy.
