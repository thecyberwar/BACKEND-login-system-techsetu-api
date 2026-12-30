"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = handler;
const http_1 = require("../_lib/http");
const firebase_rest_1 = require("../_lib/firebase-rest");
async function handler(req, res) {
    if (!(0, http_1.applyCors)(req, res))
        return;
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST, OPTIONS');
        res.writeHead(405, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Method not allowed.' }));
        return;
    }
    const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
    if (!refreshToken || refreshToken.length > 8192) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, code: 'auth/invalid-refresh-token', error: 'A valid login session is required.' }));
        return;
    }
    try {
        const tokens = await (0, firebase_rest_1.refreshFirebaseToken)(refreshToken);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            ok: true,
            idToken: tokens.access_token,
            refreshToken: tokens.refresh_token,
            expiresIn: Number(tokens.expires_in),
            user: { uid: tokens.user_id, email: tokens.email || '' },
        }));
    }
    catch (error) {
        if (error instanceof firebase_rest_1.FirebaseAuthApiError) {
            res.writeHead(error.status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, code: error.code, error: error.message }));
            return;
        }
        (0, http_1.sendServerError)(res, error);
    }
}
