# TECH SETU Login API

This is the separate Vercel authentication and profile API. The desktop app sends login and signup requests to this API; it exchanges credentials with Firebase Authentication and stores user profiles in Firestore. The renderer does not use the Firebase client SDK.

## Endpoints

- `GET /api/health` — service health
- `POST /api/auth/login` — sign in with email and password
- `POST /api/auth/signup` — create an email/password account
- `POST /api/auth/refresh` — refresh a Firebase ID token
- `GET /api/users/me` — get or initialize the signed-in user's profile
- `PATCH /api/users/me` — update `displayName` and/or `companyName`

Profile requests require `Authorization: Bearer <Firebase ID token>`. In the desktop app, Electron's main process holds and refreshes tokens; they are not returned to the React renderer. Browser-hosted development uses an in-memory fallback and is not intended for production. Firestore profile documents are keyed by the verified UID; clients cannot choose another user's document.

Failed password attempts are tracked in Firestore by a hash of the normalized email. Five consecutive credential failures lock sign-in for 15 minutes; a successful login clears the counter. This enforcement runs in the Vercel API, not in local app storage.

## Firebase setup

1. Create a Firebase project and enable **Authentication → Email/Password**.
2. Create a Firestore database.
3. Configure `FIREBASE_WEB_API_KEY` in Vercel for Firebase Identity Toolkit requests.
4. Generate a new service-account key and add its complete JSON as `FIREBASE_SERVICE_ACCOUNT_JSON`. Never commit or paste this key into source files.
5. Deploy this folder as the Vercel project root with the **Other** preset so `api/` functions are discovered.
6. Publish the included Firestore rules. The API uses the Admin SDK; browser access to Firestore stays denied.

For local API testing, copy `.env.example` to `.env.local`. The desktop app configures its Vercel URL with `LOGIN_API_URL`; browser-hosted development uses `VITE_LOGIN_API_URL`.

## Deployment boundary

The existing OTP gateway uses a persistent Express process, local data files, and Baileys WhatsApp sessions. It remains separate from login. Only account creation, sign-in, token refresh, and profile storage use this Vercel API.
