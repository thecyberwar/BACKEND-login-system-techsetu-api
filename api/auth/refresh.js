import { applyCors, sendServerError } from '../_lib/http.js';
import { FirebaseAuthApiError, refreshFirebaseToken } from '../_lib/firebase-rest.js';

export default async function handler(req, res) {
  if (!applyCors(req, res)) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  const refreshToken =
    typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
  if (!refreshToken || refreshToken.length > 8192) {
    return res.status(400).json({
      ok: false,
      code: 'auth/invalid-refresh-token',
      error: 'A valid login session is required.',
    });
  }

  try {
    const tokens = await refreshFirebaseToken(refreshToken);
    return res.status(200).json({
      ok: true,
      idToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: Number(tokens.expires_in),
      user: {
        uid: tokens.user_id,
        email: tokens.email || '',
      },
    });
  } catch (error) {
    if (error instanceof FirebaseAuthApiError) {
      return res.status(error.status).json({
        ok: false,
        code: error.code,
        error: error.message,
      });
    }
    return sendServerError(res, error);
  }
}
