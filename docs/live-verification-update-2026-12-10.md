# Live verification update — 10 December 2026

## Scope and safety
Read-only inspection of Supabase project `ufvabnxcpxhusbdgunmb` (Tartspace) and GitHub Actions on `audit/native-release-readiness-2026-12-10`. No production writes, migrations, deployments, provider changes, or merges were performed.

## Verified CI results
- Native foundation workflow run [48547546292](https://github.com/mishaelswork-lab/studio-ink-hub/actions/runs/48547546292): Android debug APK and iOS Simulator builds passed. Locked dependency install, web build/unit tests, native project sync, callback scheme checks, Android build, and iOS simulator build all passed.
- Account deletion/message evidence workflow run [48547546318](https://github.com/mishaelswork-lab/studio-ink-hub/actions/runs/48547546318): ephemeral PostgreSQL fixture setup, migration application, evidence capture, admin access, and account-deletion tests passed.
- These are isolated CI/fixture results. They do not prove production migration compatibility, actual device sign-in, or live account deletion behavior.

## Live database findings

### Signup trigger — P1
- Catalog query found zero non-internal triggers on `auth.users`.
- `public.handle_new_user()` is absent from the visible public function catalog.
- The source migration `20261205150000_create_profile_and_customer_role_on_signup.sql` creates the function and `on_auth_user_created` trigger, but neither is present live.
- Therefore profile/customer-role creation and consent-record persistence from this migration are not verified in the live project. Existing profile/role state must be reconciled before any backfill; do not blindly run the migration.
- The migration copies client-supplied Auth metadata booleans into consent rows. This is not a sufficient immutable registration attestation on its own, particularly for Google/Facebook sign-up. Keep social registration gated until a server-verifiable consent/age flow exists.

### Consultation RPC — P1
- Frontend `src/pages/StartConsultation.tsx` calls `public.start_artist_conversation(uuid,text)`.
- That RPC is absent live.
- Live public wrapper `start_consultation(uuid,text,jsonb)` delegates to `private.start_consultation`.
- The live private implementation differs materially from the source migration: it permits a 3-character brief (source requires 10), accepts up to three reference images, checks artist status but not `available=true`, increments the free-chat counter before inserts (within the same transaction), and uses existing membership/block checks. The source RPC uses a different counter sequencing and inserts an empty reference array.
- Do not replace the live wrapper with a simplistic alias. Prepare a new additive, correctly named RPC only after reconciling constraints, profile lock/quota semantics, artist availability, reference image ownership, and RLS.

### OG allocation — P1
- Live catalog contains no `artist_state_og_counters`, `assign_artist_og_state_rank`, or `artist_set_state`.
- Live `artists` schema previously inspected has no `state` or `og_state_rank` columns.
- Atomic first-150-per-state allocation is therefore not verified/enforced live. Treat this as a launch blocker. A safe backfill requires an explicit policy for existing artists and state normalization; never invent historical rank order.

### Messaging and blocking — P1/P2
Live policies inspected:
- `conversations_participant_select` currently excludes conversations when either participant has blocked the other. This contradicts the source migration intent to retain the conversation shell while hiding message content.
- `messages_participant_select` and `messages_participant_insert` both require participant membership and no mutual block. This correctly prevents message reads/sends while blocked.
- `messages_recipient_read_receipt_update` is present, but the authenticated table grants returned only SELECT and INSERT for `messages`; no UPDATE grant was returned. The live catalog query also did not find `guard_message_read_receipt_update()` or its trigger. Read-receipt update behavior is therefore not proven functional.
- The live read-receipt policy's `USING` expression does not enforce `read_at IS NULL`, and `WITH CHECK` does not require `read_at IS NOT NULL`. A trigger guard and narrow UPDATE grant are needed together if read receipts are to work safely.
- `user_blocks` grants are scoped by RLS to the blocker for SELECT/INSERT/DELETE.
- `design_requests_participant_select` exposes requests to customer or owning artist; exact field-level privacy still depends on table columns and application presentation.
- Before changing these policies, verify all frontend read-receipt update callers and ensure the trigger checks that only `read_at` changes, only the recipient updates an unread message, and the timestamp is server-set.

### Artist approval
Previously verified live `admin_review_artist` does not enforce the staged rule requiring at least two distinct non-empty image media URLs. Keep the staged stricter rule, but reconcile existing approval side effects and audit logging before replacing the live function.

## Migration dependency / readiness matrix

| Area | Live state | Source expectation | Next safe action |
|---|---|---|---|
| Signup profile/role trigger | Trigger/function absent in catalog | Trigger creates profile, customer role, copies metadata consent | Design server-side attestation and inspect existing profiles/roles before additive trigger/backfill |
| Google/Facebook signup | OAuth exists in client; registration attestation absent | Consent/18+ gate before protected use | Pending-registration flow; backend/RLS gating; web + device tests |
| OG state allocation | Counter/function/columns absent | Atomic first 150 per state | Define legacy allocation policy; then additive schema + concurrency tests |
| Consultation | Old wrapper/private function exists; called RPC missing | Atomic request + conversation + quota enforcement | Add canonical RPC after business-rule parity review |
| Conversation block shell | Live SELECT policy hides shell when blocked | Keep shell, hide messages | Additive policy correction after UI behavior review |
| Message read receipts | No UPDATE table grant/guard trigger found | Recipient-only read_at update | Add narrow grant + trigger + RLS and regression tests |
| Artist approval media threshold | Live check weaker than source | Two distinct valid image URLs | Replace only after full live function diff and audit-side-effect tests |

## Release decisions
- Do not apply migrations to production.
- Do not enable social registration until the server-side attestation gate is implemented and tested.
- Do not call consultation fixed until the exact frontend RPC exists in a test database and live migration state is reconciled.
- Do not claim OG allocation is active until atomic database enforcement is installed and concurrency-tested.
- Keep PR #6 draft/unmerged pending owner review.
