# ArtSpace security review — 5 Dec 2026

Target backend: Tartspace Supabase project ufvabnxcpxhusbdgunmb.

## Verified against the live database

- The artists table has no rating, application_status, or portfolio_images columns. Artist approval uses status; portfolio media is stored separately in portfolio_items.
- profiles.id is the auth.users foreign key and the owner key used by live RLS; profiles.user_id is a nullable legacy column. The branch now uses profiles.id for profile reads and chat quota updates.
- public.has_role(p_user_id, p_role) returns true only when p_user_id = auth.uid().
- private.users_blocked_between(p_user_a, p_user_b) returns false unless the caller is one of the two users in the pair.
- public.designs uses is_public; there is no daily_designs table.
- The live public artist rating cannot be changed through an artists.rating field because that field does not exist.
- Two Edge Functions are active in the project: create-razorpay-order and verify-razorpay-payment.

## Git branch fixes — not deployed

- Booking creation uses create_booking_hold; the client no longer supplies referral discounts or payment amounts. The order function calculates the cover charge from platform_settings and applies only the server-verified active membership discount.
- Booking UI no longer reports success when an artist ID is missing.
- Featured boost orders require an artist owned by the caller with status = active; finalization activates/extends the featured row only after captured-payment verification.
- Public artist ratings are calculated from approved customer reviews by the server-side discovery function; no profile-supplied rating is trusted.
- AI chat drops all client-supplied assistant/system/developer messages and forwards only bounded user turns with a server-owned system prompt.
- MCP booking creation uses the canonical booking-hold RPC and Razorpay order function; the unsupported cancellation tool is not exposed.
- New signed-media and admin design-visibility Edge Functions/RPCs are prepared but not deployed.
- AI chat now drops client-supplied assistant/system/developer turns and only forwards bounded user turns.
- New conversation creation and two-way peer-blocking RPC migrations are prepared; block-state lookup distinguishes whether the caller or peer created the block. The app chat flow now uses conversations/messages instead of legacy consultations tables.

## Remaining security blockers

1. guardCors still allows wildcard origins. Before production, configure an explicit allowlist for the final web domain and approved preview origins; do not guess the production domain.
2. The portfolio_items.media_url column is currently readable by anon/authenticated roles. Apply the prepared column-privilege migration only after the signed-media Edge Functions are deployed and verified.
3. The OG state/rank columns and counter table are not present in the live DB. Apply the additive atomic-allocation migration before deploying code that reads/writes those fields.
4. Admin design-visibility RPCs and the signed-media functions require Deno type-check and role/browser tests before deployment.
5. Run integration/RLS tests with disposable test accounts after the migrations are applied. CI intentionally skips those suites when no explicit test credentials are configured.

No new production migration or Edge Function deployment was performed during this review.

## Supabase security linter status

The live security check reports zero critical findings. It reports 13 warnings for SECURITY DEFINER functions executable by authenticated users. Their definitions were inspected: admin functions check the admin role; artist functions scope updates to the owning artist; booking hold checks the authenticated customer and booking constraints; get_my_artist_profile returns only auth.uid()'s row; has_role returns true only for the caller's own user ID; and artist block functions scope results/actions to the caller. These are intentional RPCs required by the app, not blanket public execution. Do not revoke their grants without replacing the dependent RLS/client paths.

## Active payment function comparison

The two live Razorpay functions are ACTIVE at version 1 with JWT verification enabled. Their server-side pricing, membership discount calculation, gateway amount verification and canonical payment finalization are present. The Git branch adds an active-artist status check before allowing a featured boost and a type-safe Web Crypto signature buffer. Those source changes are not deployed; do not claim the live functions include them until a reviewed deployment is approved.
