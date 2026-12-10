# Tartspace schema reconciliation — signup, OG, consultation and messaging
Date: 2026-12-10
Target: Supabase project `ufvabnxcpxhusbdgunmb` (Tartspace)
Branch: `audit/native-release-readiness-2026-12-10`

## Safety
Read-only live SQL/catalog inspection only. No production DDL, DML, migration, deployment or payment action was performed.

## Confirmed live schema gaps

### 1. OG state allocation migration is absent or materially incomplete
Live `public.artists` does not expose `state` or `og_state_rank`. Live catalog did not return `public.artist_state_og_counters`, `assign_artist_og_state_rank()`, or `artist_set_state(text)`.

This means the database-enforced permanent state rank allocation (including atomic counter increments and unique state/rank enforcement) is not present in the inspected live schema. The user requirement for the first 150 artist signups per Indian state is not currently verifiably enforced in production.

Do not implement a frontend counter or allocate ranks client-side. Before eventual rollout, inspect existing artist rows and state collection UX, decide how legacy artists choose a state without guessed historical rank, and test concurrent signups against isolated PostgreSQL.

### 2. Consultation start RPC mismatch remains confirmed
Live schema lacks `public.start_artist_conversation(uuid,text)`; the application source calls it. Live has an older `public.start_consultation(uuid,text,jsonb)` path. The checked-in migration atomically creates design request + conversation and applies artist availability, self-conversation, block and free-chat quota rules.

The relevant tables/columns exist live: `design_requests.customer_id/artist_id/brief/reference_images`, `conversations.customer_id/artist_id/design_request_id`, and `profiles.chat_count`. This reduces schema dependency uncertainty, but does not make the missing RPC safe to alias. Reconcile `private.users_blocked_between`, membership entitlement rules, exact conversation RLS, and quota race behavior before preparing a corrected additive migration.

### 3. Signup trigger is not visible in live catalog
The read-only query returned no `public.handle_new_user()` and no non-internal trigger on `auth.users`. Earlier catalog visibility may be restricted by connector role, so this is a high-priority unconfirmed production gap, not proof of absence.

The migration's intended function creates a profile and customer role and copies signup metadata into consent rows. However, it treats client-supplied Auth metadata flags as evidence. That is not sufficient immutable proof for social signup consent/age attestations. Do not ship this migration unchanged as the final social-registration control. First confirm the trigger via owner-level SQL Editor; then design server-verified, versioned registration attestations and enforce pending-registration restrictions in backend/RLS.

Live columns needed by the trigger exist: `profiles(id,user_id,display_name)`, `user_roles(user_id,role)`, and `consent_records(user_id,purpose,granted,policy_version)`.

### 4. Messaging is partially migrated / mixed state
Live catalog shows:
- `conversations_participant_select` policy exists.
- `messages_recipient_read_receipt_update` policy exists.
- `messages_participant_insert` and `messages_participant_select` policies exist.
- Catalog did not return `guard_message_read_receipt_update()` or a non-internal message trigger.
- Catalog did not return `get_conversation_block_state(uuid)` or `toggle_conversation_peer_block(uuid)`.

The presence of policies but absence of corresponding trigger/RPC definitions means the messaging migration set is not safely classifiable as wholly applied or wholly missing. The exact live policy expressions still need comparison with checked-in SQL. Do not replay the migrations as a group: they drop/recreate policies and functions.

The underlying columns exist for the peer/block and read receipt behavior: conversations have customer/artist/design_request IDs; messages have conversation_id, sender_id, body, attachments and read_at; user_blocks has blocker_id and blocked_id.

### 5. Artist approval photo rule differs from source migration
Live `admin_review_artist` checks for at least two portfolio rows and approves every artist portfolio item. The checked-in migration requires at least two distinct, non-empty image media URLs for approval. Its companion resubmission function also checks distinct image URLs.

Live `portfolio_items` has `media_url` and `media_type`, so the stricter predicate is structurally supportable. However, changing the approval function affects a privileged admin action and must preserve existing admin authorization, audit logging, review-state restrictions, and approval side effects. Do not overwrite live function without full body comparison and isolated tests.

### 6. Booking hold function
Live `create_booking_hold` already validates active artist, self-booking, mutual blocks, idempotency, weekly availability, exceptions, and overlapping held/pending/confirmed bookings. It also locks profile and artist rows. This is materially more than a basic booking RPC. Do not replay its migration until exact source/live function comparison is completed.

## Current prioritisation

| Priority | Item | Reason |
|---|---|---|
| P1 | Signup trigger visibility + server-backed registration attestation | Account creation/profile/role/consent integrity and social signup safety |
| P1 | Consultation RPC | Source calls missing live RPC; likely broken customer journey |
| P1 | Messaging trigger/block RPC reconciliation | Safety controls and recipient-only read receipt behavior |
| P1 | OG state allocation | Product promise is not verifiably enforced in live database |
| P1 | Distinct-photo artist approval | Avoid duplicate/video rows satisfying approval minimum |
| P1 | Account deletion/evidence | Live deletion removes conversations and messages; evidence retention remains unresolved |
| P1 | Razorpay finalizer exact diff | Payment capture integrity; staged migration not ledger-recorded |
| P2 | Admin moderation and design visibility RPCs | Verify definitions, grants, audit and UI callers |
| P2 | Service-only RLS policies | Defense-in-depth; live grants/policies already restrict client access on target tables |

## Verification status

- **Verified:** live column inventory for artists, profiles, roles, design requests, conversations, messages and portfolio items; missing OG columns/counter object; missing consultation RPC; policy names present for conversations/messages; booking hold has substantive availability controls; live artist approval function lacks distinct-photo predicate.
- **Catalog not returned:** Auth signup trigger/function, messaging read-receipt trigger function, peer-block RPCs. Owner-level dashboard confirmation still required where Auth catalog visibility is uncertain.
- **Not tested:** exact policy-expression equivalence, migration replay in isolated PostgreSQL, real signup/consultation/messaging journeys, concurrent OG allocation.
- **Not performed:** production migration, production data change, deployment, payment or merge.
