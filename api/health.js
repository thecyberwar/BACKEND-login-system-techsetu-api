import { applyCors } from './_lib/http.js';

export default function handler(req, res) {
  if (!applyCors(req, res)) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }
  return res.status(200).json({ ok: true, service: 'tech-setu-login-api' });
}
