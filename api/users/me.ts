import type { IncomingMessage, ServerResponse } from 'node:http';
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

export default async function handler(req: IncomingMessage & { body?: Record<string,unknown>; headers: Record<string,string> }, res: ServerResponse) {
  if (!applyCors(req, res)) return;
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH, OPTIONS');
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed.' })); return;
  }

  const authorization = req.headers['authorization'] || '';
  if (!/^Bearer\s+\S+$/i.test(authorization)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Sign in is required.' })); return;
  }

  try {
    const token = authorization.replace(/^Bearer\s+/i, '');
    const user = await verifyIdToken(token);
    if (!user) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Sign in is required.' })); return;
    }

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
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, profile: serializeProfile(user.uid, created.data()) })); return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, profile: serializeProfile(user.uid, profileSnapshot.data()) })); return;
    }

    const body = req.body || {};
    const patch: Record<string, unknown> = {};
    if (Object.prototype.hasOwnProperty.call(body, 'displayName')) {
      if (typeof body.displayName !== 'string' || (body.displayName as string).trim().length > 80) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Name must be at most 80 characters.' })); return;
      }
      patch.displayName = (body.displayName as string).trim();
    }
    if (Object.prototype.hasOwnProperty.call(body, 'companyName')) {
      if (typeof body.companyName !== 'string' || (body.companyName as string).trim().length > 120) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Company name must be at most 120 characters.' })); return;
      }
      patch.companyName = (body.companyName as string).trim();
    }
    if (Object.keys(patch).length === 0) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'No supported profile fields were provided.' })); return;
    }

    patch.email = user.email;
    patch.updatedAt = serverTimestamp();
    if (!profileSnapshot.exists) patch.createdAt = serverTimestamp();
    await profileRef.set(patch, { merge: true });
    const updated = await profileRef.get();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, profile: serializeProfile(user.uid, updated.data()) }));
  } catch (error) {
    sendServerError(res, error);
  }
}
