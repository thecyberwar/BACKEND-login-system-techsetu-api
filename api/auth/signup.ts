import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyCors, sendServerError } from '../_lib/http';
import { FirebaseAuthApiError, signUpWithPassword } from '../_lib/firebase-rest';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!applyCors(req as any, res as any)) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';

  if (!email || !password || email.length > 254 || password.length > 4096 || displayName.length > 80) {
    return res.status(400).json({ ok: false, code: 'auth/invalid-input', error: 'Please check the email, password, and name fields.' });
  }

  try {
    const account = await signUpWithPassword(email, password, displayName);
    return res.status(201).json({
      ok: true,
      idToken: account.idToken,
      refreshToken: account.refreshToken,
      expiresIn: Number(account.expiresIn),
      user: {
        uid: account.localId,
        email: account.email || email,
        displayName: account.displayName || displayName,
        emailVerified: Boolean(account.emailVerified),
      },
    });
  } catch (error) {
    if (error instanceof FirebaseAuthApiError) {
      return res.status(error.status).json({ ok: false, code: error.code, error: error.message });
    }
    return sendServerError(res as any, error);
  }
}
