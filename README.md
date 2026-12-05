# ArtSpace Connect

**Where art of tattoos gets a start.**

ArtSpace Connect helps customers discover tattoo and piercing artists, explore portfolios, request consultations, and book appointments. Artists manage their profiles, portfolios, availability, and bookings. Admins review artists and moderate platform content.

## Technology

- Vite, React, TypeScript
- Tailwind CSS and shadcn/ui
- Supabase Auth, PostgreSQL, Row Level Security, Storage and Edge Functions
- Razorpay payments, with order creation and payment verification performed server-side
- Private Supabase Storage buckets for artist portfolio media
- AI consultation through server-side integrations

## Current platform pricing

- Booking cover charge: ₹49 base (10% member discount may apply)
- Membership: ₹399, lifetime access
- Featured artist boost: ₹499 for 30 days

Prices are configured and verified server-side. Do not trust client-supplied payment amounts.

## Security notes

- Admin access is granted through the Supabase role system. There are no default admin usernames or passwords.
- Never commit .env, access tokens, service-role keys, Razorpay secrets, or other credentials.
- Artist portfolios and reels use private storage. Public media delivery must use approved, signed-media server endpoints.
- Do not apply migrations without checking them against the live Tartspace schema and migration history.

## Supabase project

The ArtSpace backend is the Tartspace Supabase project:

ufvabnxcpxhusbdgunmb

Use the project URL and publishable/anon key from that project's Supabase settings. Never substitute another Supabase project.

## Local development

1. Install Node.js 22 or the version configured in CI.
2. Copy .env.example to .env.local.
3. Fill in the Tartspace project URL and publishable key locally. Do not commit .env.local.
4. Install dependencies and start the dev server:

~~~sh
npm ci
npm run dev
~~~

Run the repository's lint, test, and build scripts before opening a pull request.

This project is developed with [Lovable](https://lovable.dev). Changes are tracked in GitHub and reviewed through pull requests before merge or deployment.
