# ArtSpace Connect

Build a tattoo artist booking platform called "ArtSpace" with THREE interfaces:

CUSTOMER APP:

- Phone OTP login

- Browse studios by location

- View artist portfolios  

- Book appointments (₹49 cover charge)

- Pay via Razorpay

- AI tattoo style consultant

ARTIST DASHBOARD:

- Login with username/password

- View/accept/reject bookings

- Upload portfolio images

- Set availability

- Track earnings

ADMIN PANEL:

- Login: admin/admin123

- Add/manage artists

- View all bookings

- Analytics dashboard

DESIGN:

- Dark theme: bg #09090c, gold #c9a96e

- Fonts: Cinzel (headings), DM Sans (body)

- Premium, elegant feel

TECH:

- Next.js + React + TypeScript + Tailwind

- PostgreSQL database

- Razorpay payments

- AWS S3 for images

- Google Gemini for AI (free)

- Firebase Auth for OTP

Include sample data: 5 studios in Bengaluru, 6 artists with different specialties.

Make it fully responsive and production-ready.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/14974305-742c-46c1-884a-ecc456ee5259).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

### Dependency lockfiles

- CI installs the application with the frozen `bun.lock` used by the launch build.
- The launch-branch CI workflow also regenerates `package-lock.json` from `package.json` and verifies it with `npm ci` on same-repository pull requests.
- Do not hand-edit lockfile dependency trees; update `package.json` and let the corresponding package manager regenerate its lockfile.
