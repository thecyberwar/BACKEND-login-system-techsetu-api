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
        res.writeHead(405);
        res.end(JSON.stringify({ ok: false, error: 'Method not allowed.' }));
        return;
    }
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password || email.length > 254 || password.length > 4096) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, code: 'auth/invalid-input', error: 'Please enter a valid email and password.' }));
        return;
    }
    try {
        const account = await (0, firebase_rest_1.signInWithPassword)(email, password);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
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
