"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = handler;
const http_1 = require("../_lib/http");
const firebase_rest_1 = require("../_lib/firebase-rest");
const firestore_1 = require("../_lib/firestore");
function serializeProfile(uid, data = {}) {
    const d = data || {};
    return {
        uid,
        email: d.email || '',
        displayName: d.displayName || '',
        companyName: d.companyName || '',
        createdAt: d.createdAt?.toDate?.().toISOString() || null,
        updatedAt: d.updatedAt?.toDate?.().toISOString() || null,
    };
}
async function handler(req, res) {
    if (!(0, http_1.applyCors)(req, res))
        return;
    if (req.method !== 'GET' && req.method !== 'PATCH') {
        res.setHeader('Allow', 'GET, PATCH, OPTIONS');
        res.writeHead(405, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Method not allowed.' }));
        return;
    }
    const authorization = req.headers['authorization'] || '';
    if (!/^Bearer\s+\S+$/i.test(authorization)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Sign in is required.' }));
        return;
    }
    try {
        const token = authorization.replace(/^Bearer\s+/i, '');
        const user = await (0, firebase_rest_1.verifyIdToken)(token);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'Sign in is required.' }));
            return;
        }
        const db = await (0, firestore_1.getDb)();
        const profileRef = db.collection('userProfiles').doc(user.uid);
        const profileSnapshot = await profileRef.get();
        if (req.method === 'GET') {
            if (!profileSnapshot.exists) {
                const initial = {
                    email: user.email,
                    displayName: user.name,
                    companyName: '',
                    createdAt: (0, firestore_1.serverTimestamp)(),
                    updatedAt: (0, firestore_1.serverTimestamp)(),
                };
                await profileRef.set(initial, { merge: true });
                const created = await profileRef.get();
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: true, profile: serializeProfile(user.uid, created.data()) }));
                return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, profile: serializeProfile(user.uid, profileSnapshot.data()) }));
            return;
        }
        const body = req.body || {};
        const patch = {};
        if (Object.prototype.hasOwnProperty.call(body, 'displayName')) {
            if (typeof body.displayName !== 'string' || body.displayName.trim().length > 80) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Name must be at most 80 characters.' }));
                return;
            }
            patch.displayName = body.displayName.trim();
        }
        if (Object.prototype.hasOwnProperty.call(body, 'companyName')) {
            if (typeof body.companyName !== 'string' || body.companyName.trim().length > 120) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Company name must be at most 120 characters.' }));
                return;
            }
            patch.companyName = body.companyName.trim();
        }
        if (Object.keys(patch).length === 0) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'No supported profile fields were provided.' }));
            return;
        }
        patch.email = user.email;
        patch.updatedAt = (0, firestore_1.serverTimestamp)();
        if (!profileSnapshot.exists)
            patch.createdAt = (0, firestore_1.serverTimestamp)();
        await profileRef.set(patch, { merge: true });
        const updated = await profileRef.get();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, profile: serializeProfile(user.uid, updated.data()) }));
    }
    catch (error) {
        (0, http_1.sendServerError)(res, error);
    }
}
