# TECH SETU Login API

This is the separate Firebase-backed user profile API for Vercel. Passwords are never sent to or stored by this API: users sign up and sign in with Firebase Authentication in the app. The API verifies Firebase ID tokens and stores profile data under the authenticated user's UID in Firestore.

## Endpoints

- `GET /api/health` — service health
- `GET /api/users/me` — get or initialize the signed-in user's profile
- `PATCH /api/users/me` — update `displayName` and/or `companyName`

Every profile request requires `Authorization: Bearer <Firebase ID token>`. Firestore profile documents are keyed by the verified UID; clients cannot choose another user's document.

## Firebase setup

1. Create a Firebase project and enable **Authentication → Email/Password**.
2. Create a Firestore database.
3. Generate a service-account key in Firebase project settings.
4. Add `FIREBASE_SERVICE_ACCOUNT_JSON` to the Vercel project as the complete service-account JSON string. Never commit or paste this key into source files.
5. Add `ALLOWED_ORIGINS` as a comma-separated list of the exact production app origin(s).
6. Deploy this folder as the Vercel project root.
7. Publish the included Firestore rules. The API uses the Admin SDK; browser access to Firestore stays denied.

For local development, copy `.env.example` to `.env.local` and use the local app origin in `ALLOWED_ORIGINS`.

## Deployment boundary

The existing OTP gateway uses a persistent Express process, local data files, and Baileys WhatsApp sessions. This login API can run on Vercel Functions, but the existing WhatsApp gateway must remain on a persistent host with durable storage. Configure the app's Firebase web settings with `VITE_FIREBASE_*` variables and configure the core gateway with the same Firebase service account before using Firebase login against it.
