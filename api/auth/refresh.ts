import type { IncomingMessage, ServerResponse } from 'node:http';
import { applyCors, sendServerError } from '../_lib/http';
import { FirebaseAuthApiError, refreshFirebaseToken } from '../_lib/firebase-rest';

export default async function handler(req: IncomingMessage & { body?: Record<string,unknown> }, res: ServerResponse) {
  if (!applyCors(req, res)) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed.' })); return;
  }

  const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
  if (!refreshToken || refreshToken.length > 8192) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, code: 'auth/invalid-refresh-token', error: 'A valid login session is required.' })); return;
  }

  try {
    const tokens = await refreshFirebaseToken(refreshToken);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      idToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: Number(tokens.expires_in),
      user: { uid: tokens.user_id, email: tokens.email || '' },
    }));
  } catch (error) {
    if (error instanceof FirebaseAuthApiError) {
      res.writeHead(error.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, code: error.code, error: error.message })); return;
    }
    sendServerError(res, error);
  }
}
