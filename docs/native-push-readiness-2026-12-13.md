# Native push readiness audit — 13 December 2026

## Verified repository state

- The app uses Capacitor 8.6.3 (capacitor.config.ts, package.json) with app ID com.tart.
- Web Push registration exists in src/lib/push.ts. It explicitly returns false on native platforms; browser PushManager is not treated as APNs/FCM.
- The web flow retrieves its VAPID public key from get-vapid-key, requests browser permission, and stores endpoint plus encryption keys in public.push_subscriptions.
- The live Tartspace push_subscriptions table has RLS enabled and an authenticated owner-only policy requiring user_id = auth.uid() for all operations. The authenticated role has table privileges; service_role also has backend access.
- The service worker displays generic push notifications and routes notification clicks into the app.
- The booking reminder Edge Function now queries canonical bookings.starts_at and formats display times in Asia/Kolkata.
- Android manifest currently declares INTERNET only. The Android Gradle file conditionally applies Google's services plugin if android/app/google-services.json exists; its own comment says push will not work without that file.
- No Capacitor Push Notifications plugin is declared in package.json. No native push token registration path was found in src/lib/push.ts.
- The iOS Info.plist inspected does not itself establish APNs capability. An Apple Developer push key, signing capability/entitlements, native registration and backend token storage still need verification.

## Security and delivery notes

- Do not send tattoo descriptions, health details, private chat contents or other sensitive booking details in lock-screen notification payloads. Use an opaque booking reference and deep link.
- Notification delivery/opened status is not artist acceptance. The database response deadline and artist RPC remain authoritative.
- Optional foreground sound/alarm must be opt-in, respect OS notification/sound settings and stop immediately when the artist responds or the deadline expires. Do not promise call-like ringing while the app is backgrounded, force-stopped or notifications are disabled.
- The current reminder sender has no verified per-reminder delivery ledger. A scheduler running repeatedly around the T-60/T-30/T-15 windows could deliver duplicates. Add an idempotent server-side delivery ledger before enabling a frequent production schedule.
- VAPID secrets, FCM configuration, APNs credentials, signing assets and scheduler configuration were not read or exposed in this audit.

## Required owner setup before native push QA

1. Android: create/configure Firebase project and Android app for package com.tart; add the correct google-services.json through the approved secret/secure-file workflow; enable FCM and test on physical Android devices.
2. iOS: configure the Apple Developer App ID for Push Notifications; create APNs authentication key and configure the provider; set signing capability/entitlements; test on physical iPhone devices.
3. Approve the backend token model and RLS policies for device tokens, including per-user ownership, revocation and stale-token cleanup.
4. Add and pin the Capacitor native push dependency, implement permission/registration/token-refresh/deep-link handlers, and ensure logout/account deletion removes device registrations.
5. Add a durable, idempotent reminder delivery ledger and a protected scheduler. Do not expose service-role credentials to clients.
6. Perform end-to-end tests for artist booking alerts, customer reminders, denied permissions, token rotation, logout, deleted accounts, DND and app termination.

## Status

Web push foundation: implemented in repository; actual delivery not verified.

Native Android/iOS push: not implemented / not verified.

No production configuration, credentials, migrations or deployments were changed during this audit.