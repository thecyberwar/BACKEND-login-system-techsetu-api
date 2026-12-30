import { applyCors, sendServerError } from '../_lib/http.js';

function serializeProfile(uid, data = {}) {
  return {
    uid,
    email: data.email || '',
    displayName: data.displayName || '',
    companyName: data.companyName || '',
    createdAt: data.createdAt?.toDate?.().toISOString() || null,
    updatedAt: data.updatedAt?.toDate?.().toISOString() || null,
  };
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) return;
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string' || !/^Bearer\s+\S+$/i.test(authorization)) {
    return res.status(401).json({ ok: false, error: 'Sign in is required.' });
  }

  try {
    const { authenticateRequest, getFirebaseServices } = await import('../_lib/firebase.js');
    const user = await authenticateRequest(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'Sign in is required.' });
    }

    const { db, fieldValue, auth } = getFirebaseServices();
    const profileRef = db.collection('userProfiles').doc(user.uid);
    const profileSnapshot = await profileRef.get();

    if (req.method === 'GET') {
      if (!profileSnapshot.exists) {
        const initialProfile = {
          email: user.email || '',
          displayName: user.name || '',
          companyName: '',
          createdAt: fieldValue.serverTimestamp(),
          updatedAt: fieldValue.serverTimestamp(),
        };
        await profileRef.set(initialProfile, { merge: true });
        const createdProfile = await profileRef.get();
        return res.status(200).json({
          ok: true,
          profile: serializeProfile(user.uid, createdProfile.data()),
        });
      }

      return res.status(200).json({
        ok: true,
        profile: serializeProfile(user.uid, profileSnapshot.data()),
      });
    }

    const body = req.body || {};
    const patch = {};
    if (Object.hasOwn(body, 'displayName')) {
      if (typeof body.displayName !== 'string' || body.displayName.trim().length > 80) {
        return res.status(400).json({ ok: false, error: 'Name must be at most 80 characters.' });
      }
      patch.displayName = body.displayName.trim();
    }
    if (Object.hasOwn(body, 'companyName')) {
      if (typeof body.companyName !== 'string' || body.companyName.trim().length > 120) {
        return res.status(400).json({ ok: false, error: 'Company name must be at most 120 characters.' });
      }
      patch.companyName = body.companyName.trim();
    }
    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ ok: false, error: 'No supported profile fields were provided.' });
    }

    if (patch.displayName !== undefined) {
      await auth.updateUser(user.uid, { displayName: patch.displayName });
    }
    patch.email = user.email || '';
    patch.updatedAt = fieldValue.serverTimestamp();
    if (!profileSnapshot.exists) {
      patch.createdAt = fieldValue.serverTimestamp();
    }
    await profileRef.set(patch, { merge: true });

    const updatedSnapshot = await profileRef.get();
    return res.status(200).json({
      ok: true,
      profile: serializeProfile(user.uid, updatedSnapshot.data()),
    });
  } catch (error) {
    if (error?.code === 'auth/user-not-found') {
      return res.status(401).json({ ok: false, error: 'This account is no longer available.' });
    }
    return sendServerError(res, error);
  }
}
