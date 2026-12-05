# Native App Implementation Plan

**Release direction:** Android and iOS launch together. The existing web app remains supporting infrastructure for web access, legal/support content, OAuth callbacks and app/universal links.

**Architecture:** Preserve the existing Vite + React + TypeScript application and Supabase backend. Add Capacitor as a native shell; do not create a second frontend or backend.

## Gate 0 — Source and environment
- Work from the latest verified GitHub main revision on a dedicated native branch.
- Keep local environment files out of Git; `.env.example` contains only documented placeholders.
- Confirm the runtime uses Supabase project `ufvabnxcpxhusbdgunmb`.
- Confirm auth redirect URLs, OAuth providers, upload flows, payment flows and edge-function endpoints.
- Do not build mobile binaries until backend URL and publishable key are provided by the build environment.

## Gate 1 — Capacitor foundation
- Add compatible `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, and `@capacitor/ios` dependencies.
- Update `package.json` and `package-lock.json` in the same change.
- Add a Capacitor config with `webDir: "dist"`; do not hardcode a production web URL.
- Keep the native app identifier provisional until the owner confirms the final reverse-domain identifier.
- Add explicit build/sync/open scripts without changing existing web scripts.

## Gate 2 — Native projects
- Generate Android and iOS projects only after dependency CI passes.
- Commit generated native project files and document Android Studio / Xcode build requirements.
- Confirm the web build is copied into the native projects by Capacitor sync.

## Gate 3 — Native behaviour
- Implement and test cold-start and warm-start deep links for auth, booking and chat routes.
- Verify OAuth callback handling and session persistence in native WebViews.
- Validate status bar, safe areas, keyboard resizing, back navigation and app lifecycle.
- Request camera/photo permissions only when needed and explain their purpose.
- Validate media uploads on real devices and slow networks.
- Add native push only with correct APNs/FCM credentials and user consent.

## Gate 4 — Payments and store policy
- Preserve server-side Razorpay order creation and signature verification.
- Treat payments for real-world tattoo/piercing services separately from digital goods.
- Do not expose Razorpay checkout for iOS digital memberships, boosts or other in-app digital entitlements unless a current Apple policy-compliant purchase path is implemented.
- Implement and verify Google Play billing / Apple In-App Purchase where required before enabling digital goods.
- Never use real charges or refunds during development QA.

## Gate 5 — Release verification
- Test Android and iOS on physical devices, including fresh install, upgrade, login, logout, account deletion, uploads, booking, chat, notifications and payment sandbox paths.
- Verify privacy disclosures, permission strings, age ratings, store screenshots and support/legal URLs.
- Keep release signing keys and store credentials out of the repository.
- No publishing or store submission without explicit owner approval.

## Current status
- Audit completed: no Capacitor packages or native projects existed at the audited revision.
- Runtime Supabase connection observed successfully against the approved Tartspace project.
- Latest main was reconciled onto the dedicated native branch.
- Tracked `.env` removed from the native branch; `.env.example` remains the safe template.
- Capacitor dependencies and native projects are not yet implemented.
