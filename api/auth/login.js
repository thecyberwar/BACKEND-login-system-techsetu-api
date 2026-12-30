import { applyCors, sendServerError } from '../_lib/http.js';
import { FirebaseAuthApiError, signInWithPassword } from '../_lib/firebase-rest.js';
import { getFirebaseServices } from '../_lib/firebase.js';
import {
  clearLoginAttempts,
  getLoginAttemptState,
  recordLoginFailure,
} from '../_lib/login-attempts.js';

export function createLoginHandler({
  getDatabase = () => getFirebaseServices().db,
  authenticate = signInWithPassword,
} = {}) {
  return async function handler(req, res) {
    if (!applyCors(req, res)) return;
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST, OPTIONS');
      return res.status(405).json({ ok: false, error: 'Method not allowed.' });
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password || email.length > 254 || password.length > 4096) {
      return res.status(400).json({
        ok: false,
        code: 'auth/invalid-input',
        error: 'Please enter a valid email address and password.',
      });
    }

    let db;
    try {
      db = getDatabase();
      const attemptState = await getLoginAttemptState(db, email);
      if (attemptState.lockedUntil > Date.now()) {
        return res.status(429).json({
          ok: false,
          code: 'auth/too-many-requests',
          error: 'Too many failed login attempts. Please try again in 15 minutes.',
        });
      }

      const account = await authenticate(email, password);
      await clearLoginAttempts(db, email);
      return res.status(200).json({
        ok: true,
        idToken: account.idToken,
        refreshToken: account.refreshToken,
        expiresIn: Number(account.expiresIn),
        user: {
          uid: account.localId,
          email: account.email || email,
          displayName: account.displayName || '',
          emailVerified: Boolean(account.emailVerified),
        },
      });
    } catch (error) {
      if (error instanceof FirebaseAuthApiError) {
        if (error.code === 'auth/invalid-credential') {
          try {
            const attemptState = await recordLoginFailure(db, email);
            if (attemptState.lockedUntil > Date.now()) {
              return res.status(429).json({
                ok: false,
                code: 'auth/too-many-requests',
                error: 'Too many failed login attempts. Please try again in 15 minutes.',
              });
            }
          } catch (rateLimitError) {
            return sendServerError(res, rateLimitError);
          }
        }
        return res.status(error.status).json({
          ok: false,
          code: error.code,
          error: error.message,
        });
      }
      return sendServerError(res, error);
    }
  };
}

export default createLoginHandler();
