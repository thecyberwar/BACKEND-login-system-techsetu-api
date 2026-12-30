"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Firestore = exports.FirestoreDoc = exports.serverTimestamp = void 0;
exports.getDb = getDb;
const node_crypto_1 = require("node:crypto");
function getServiceAccount() {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw)
        throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured.');
    return JSON.parse(raw);
}
async function getAccessToken() {
    const sa = getServiceAccount();
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
        iss: sa.client_email,
        sub: sa.client_email,
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
        scope: 'https://www.googleapis.com/auth/datastore',
    })).toString('base64url');
    const sign = (0, node_crypto_1.createSign)('RSA-SHA256');
    sign.update(`${header}.${payload}`);
    const signature = sign.sign(sa.private_key.replace(/\\n/g, '\n'), 'base64url');
    const jwt = `${header}.${payload}.${signature}`;
    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
    });
    const data = await res.json();
    if (!data.access_token)
        throw new Error('Could not get Firestore access token.');
    return data.access_token;
}
function toFirestore(obj) {
    const fields = {};
    for (const [k, v] of Object.entries(obj)) {
        if (v === null || v === undefined)
            fields[k] = { nullValue: null };
        else if (typeof v === 'string')
            fields[k] = { stringValue: v };
        else if (typeof v === 'number')
            fields[k] = Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
        else if (typeof v === 'boolean')
            fields[k] = { booleanValue: v };
        else if (v._serverTimestamp)
            fields[k] = { timestampValue: new Date().toISOString() };
        else
            fields[k] = { stringValue: String(v) };
    }
    return { fields };
}
function fromFirestore(fields) {
    const obj = {};
    for (const [k, v] of Object.entries(fields)) {
        const fv = v;
        if ('stringValue' in fv)
            obj[k] = fv.stringValue;
        else if ('integerValue' in fv)
            obj[k] = Number(fv.integerValue);
        else if ('doubleValue' in fv)
            obj[k] = fv.doubleValue;
        else if ('booleanValue' in fv)
            obj[k] = fv.booleanValue;
        else if ('timestampValue' in fv)
            obj[k] = { toDate: () => new Date(fv.timestampValue) };
        else
            obj[k] = null;
    }
    return obj;
}
const serverTimestamp = () => ({ _serverTimestamp: true });
exports.serverTimestamp = serverTimestamp;
class FirestoreDoc {
    constructor(baseUrl, token, collection, docId) {
        this.url = `${baseUrl}/${collection}/${docId}`;
        this.token = token;
    }
    async get() {
        const res = await fetch(this.url, { headers: { Authorization: `Bearer ${this.token}` } });
        if (res.status === 404)
            return { exists: false, data: () => null };
        const raw = await res.json();
        return { exists: true, data: () => fromFirestore(raw.fields || {}) };
    }
    async set(data, options = {}) {
        const body = toFirestore(data);
        if (options.merge) {
            const mask = Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
            await fetch(`${this.url}?${mask}`, {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
        }
        else {
            await fetch(this.url, {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
        }
    }
    async delete() {
        await fetch(this.url, { method: 'DELETE', headers: { Authorization: `Bearer ${this.token}` } });
    }
}
exports.FirestoreDoc = FirestoreDoc;
class Firestore {
    constructor(projectId, token) {
        this.baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
        this.token = token;
    }
    collection(name) {
        return { doc: (id) => new FirestoreDoc(this.baseUrl, this.token, name, id) };
    }
    async runTransaction(fn) {
        return fn(this);
    }
}
exports.Firestore = Firestore;
let _db = null;
let _tokenExpiry = 0;
async function getDb() {
    if (_db && Date.now() < _tokenExpiry)
        return _db;
    const sa = getServiceAccount();
    const token = await getAccessToken();
    _db = new Firestore(sa.project_id, token);
    _tokenExpiry = Date.now() + 55 * 60 * 1000;
    return _db;
}
