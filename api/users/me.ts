import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyCors, sendServerError } from '../_lib/http';
import { verifyIdToken } from '../_lib/firebase-rest';
import { getDb, serverTimestamp } from '../_lib/firestore';

function serializeProfile(uid: string, data: Record<string, unknown> | null = {}) {
  const d = data || {};
  return {
    uid,
    email: d.email || '',
    displayName: d.displayName || '',
    companyName: d.companyName || '',
    createdAt: (d.createdAt as { toDate?: () => Date })?.toDate?.().toISOString() || null,
    updatedAt: (d.updatedAt as { toDate?: () => Date })?.toDate?.().toISOString() || null,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!applyCors(req as any, res as any)) return;
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string' || !/^Bearer\s+\S+$/i.test(authorization)) {
    return res.status(401).json({ ok: false, error: 'Sign in is required.' });
  }

  try {
    const token = authorization.replace(/^Bearer\s+/i, '');
    const user = await verifyIdToken(token);
    if (!user) return res.status(401).json({ ok: false, error: 'Sign in is required.' });

    const db = await getDb();
    const profileRef = db.collection('userProfiles').doc(user.uid);
    const profileSnapshot = await profileRef.get();

    if (req.method === 'GET') {
      if (!profileSnapshot.exists) {
        const initial = {
          email: user.email,
          displayName: user.name,
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await profileRef.set(initial, { merge: true });
        const created = await profileRef.get();
        return res.status(200).json({ ok: true, profile: serializeProfile(user.uid, created.data()) });
      }
      return res.status(200).json({ ok: true, profile: serializeProfile(user.uid, profileSnapshot.data()) });
    }

    // PATCH
    const body = req.body || {};
    const patch: Record<string, unknown> = {};
    if (Object.hasOwn(body, 'displayName')) {
      if (typeof body.displayName !== 'string' || body.displayName.trim().length > 80)
        return res.status(400).json({ ok: false, error: 'Name must be at most 80 characters.' });
      patch.displayName = body.displayName.trim();
    }
    if (Object.hasOwn(body, 'companyName')) {
      if (typeof body.companyName !== 'string' || body.companyName.trim().length > 120)
        return res.status(400).json({ ok: false, error: 'Company name must be at most 120 characters.' });
      patch.companyName = body.companyName.trim();
    }
    if (Object.keys(patch).length === 0)
      return res.status(400).json({ ok: false, error: 'No supported profile fields were provided.' });

    patch.email = user.email;
    patch.updatedAt = serverTimestamp();
    if (!profileSnapshot.exists) patch.createdAt = serverTimestamp();
    await profileRef.set(patch, { merge: true });
    const updated = await profileRef.get();
    return res.status(200).json({ ok: true, profile: serializeProfile(user.uid, updated.data()) });
  } catch (error) {
    return sendServerError(res as any, error);
  }
}
