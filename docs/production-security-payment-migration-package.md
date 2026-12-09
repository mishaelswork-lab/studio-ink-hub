# Production security and payment migration package — approval required

Target: Tartspace Supabase project ufvabnxcpxhusbdgunmb only.
Branch: native-release-foundation-2026-12-06.
Status: prepared for owner review; NOT applied to production.

## Included migrations (apply in timestamp order)

1. supabase/migrations/20261208190000_guard_razorpay_booking_capture.sql
   - Replaces the service-role-only Razorpay finalizer.
   - Checks payment attribution and state, locks the artist and booking, rejects expired holds and overlapping active bookings/holds, and atomically captures the payment and moves the booking to pending.
2. supabase/migrations/20261209140000_service_only_rls_policies.sql
   - Adds restrictive deny-client policies to artist_leads, availability_exceptions, instagram_connections, and instagram_oauth_states.
   - Existing service_role backend access is preserved.
3. supabase/migrations/20261209150000_harden_security_definer_permissions.sql
   - Explicitly revokes PUBLIC and anon execution from the 13 authenticated-callable SECURITY DEFINER functions.
   - Retains authenticated and service_role execution where the application/database paths require it.
   - Prevents an admin from reviewing their own artist application or moderating their own artist reel.

## Verification evidence

- Razorpay capture/rollback/idempotency/entitlement test: GitHub Actions run 48251382001 passed.
- Razorpay concurrency test: same run, step "Test concurrent booking conflict and duplicate callbacks" passed. It exercises an overlapping booking committing while finalization waits on the artist lock, plus two simultaneous callbacks for the same payment.
- Service-only RLS test: run 48250990009 passed.
- Customer/artist/admin permission test for the five highest-risk functions: run 48251131392 passed.
- Razorpay signature/gateway helper tests and Edge Function type-check: run 48251476021 passed. The helper validates the exact HMAC order_id|payment_id payload and the expected order, amount, INR currency and captured status.

## Live-schema findings and limits

- Live Tartspace function ACLs showed authenticated, service_role and postgres grants for the thirteen functions; no PUBLIC or anon execute grant appeared. The ACL migration makes the intended boundary explicit and durable.
- Live definitions already had caller/ownership checks for the artist self-service functions, booking creation, role lookup and block functions. Live user_roles grants give authenticated SELECT only; authenticated has no INSERT, UPDATE or DELETE privilege, so a user cannot directly grant themselves a role.
- Two missing self-moderation checks were found and fixed in the staged migration: admin_review_artist and admin_review_reel.
- Direct frontend callers found (nine functions): AdminPanel (three admin functions); ArtistDashboard (booking confirmation and weekly availability); ArtistProfileEditor (application resubmission, availability and profile update); BookingPage (booking hold).
- has_role is used by database policies/triggers and admin RPCs. No direct frontend call was found for get_my_artist_profile, is_artist_blocked or toggle_artist_block in the inspected UI files. The current useBlock hook accesses user_blocks directly under RLS rather than calling toggle_artist_block.
- The complete historical migration chain still cannot be replayed from an empty database because an older migration references public.portfolio_items without creating it. Therefore the payment and permission fixtures are isolated regression fixtures, not a complete clone of the live schema.
- No real Razorpay sandbox transaction was run; no Razorpay sandbox credentials were available in this task. Signature logic is unit-tested with deterministic HMAC fixtures; provider API behavior still needs a sandbox transaction with owner-supplied test credentials.
- Browser tests using three real application accounts are not yet run.

## Required production procedure after approval

1. Confirm the project ID in Supabase is exactly ufvabnxcpxhusbdgunmb.
2. Export/retain a database backup and migration rollback point.
3. Run scripts/preflight-security-payment-migrations.sql read-only and save its output with the release record.
4. Review the three migration files and confirm current migration history has no duplicate versions.
5. Apply the migrations in timestamp order during a controlled maintenance window.
6. Run scripts/verify-security-payment-migrations.sql read-only.
7. Run a Razorpay sandbox payment and booking conflict scenario; confirm no duplicate charge or duplicate booking.
8. Check Edge Function logs and payment/booking rows, then monitor failures and lock waits.

## Rollback / recovery

- RLS policies: drop only the four named restrictive policies if a verified application incompatibility requires it. Do not remove RLS or broaden table grants.
- SECURITY DEFINER ACLs: restore only the exact preflight ACL snapshot if a verified caller is broken. Do not grant PUBLIC or anon. Do not restore the pre-fix self-moderation behavior.
- Razorpay finalizer: do not blindly restore the old finalizer because it lacks the new expiry/overlap checks. If a defect is found, disable new booking payment initiation, preserve captured-payment records, reconcile with Razorpay, and deploy a reviewed corrective function. Never delete or rewrite payment history.
- No real charge, refund, production deploy, production migration, or irreversible action is included in this package.

## Owner approval gate

This package is ready for review only after the latest Razorpay HMAC/Edge Function workflow is green. Applying it to production requires separate explicit approval.
