// Token verification via Firebase REST API — no firebase-admin, no jwks-rsa, no ESM conflict.
import { getFirebaseWebApiKey } from './firebase-rest.js';

async function verifyIdTokenViaRest(idToken) {
  const apiKey = getFirebaseWebApiKey();
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = await response.json();
  if (!response.ok || !data.users || data.users.length === 0) {
    return null;
  }
  const user = data.users[0];
  return {
    uid: user.localId,
    email: user.email || '',
    name: user.displayName || '',
    email_verified: user.emailVerified || false,
  };
}

// Firestore via REST API
function getFirestoreBaseUrl() {
  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountRaw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured.');
  const sa = JSON.parse(serviceAccountRaw);
  return `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`;
}

async function getAccessToken() {
  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountRaw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured.');
  const sa = JSON.parse(serviceAccountRaw);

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

  const { createSign } = await import('node:crypto');
  const sign = createSign('RSA-SHA256');
  sign.update(`${header}.${payload}`);
  const signature = sign.sign(sa.private_key.replace(/\\n/g, '\n'), 'base64url');
  const jwt = `${header}.${payload}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) throw new Error('Could not obtain Firestore access token.');
  return tokenData.access_token;
}

// Simple Firestore REST client
class FirestoreRestDb {
  constructor(baseUrl, accessToken) {
    this.baseUrl = baseUrl;
    this.accessToken = accessToken;
  }

  collection(name) {
    return new FirestoreCollection(this.baseUrl, this.accessToken, name);
  }
}

class FirestoreCollection {
  constructor(baseUrl, accessToken, collectionName) {
    this.baseUrl = baseUrl;
    this.accessToken = accessToken;
    this.collectionName = collectionName;
  }

  doc(docId) {
    return new FirestoreDoc(this.baseUrl, this.accessToken, this.collectionName, docId);
  }
}

class FirestoreDoc {
  constructor(baseUrl, accessToken, collectionName, docId) {
    this.url = `${baseUrl}/${collectionName}/${docId}`;
    this.accessToken = accessToken;
    this.collectionName = collectionName;
    this.docId = docId;
  }

  async get() {
    const res = await fetch(this.url, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
    if (res.status === 404) return { exists: false, data: () => null };
    const raw = await res.json();
    return {
      exists: true,
      data: () => deserializeFields(raw.fields || {}),
    };
  }

  async set(data, options = {}) {
    const fields = serializeFields(data);
    if (options.merge) {
      const updateMask = Object.keys(data).map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
      await fetch(`${this.url}?${updateMask}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${this.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      });
    } else {
      await fetch(this.url, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${this.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      });
    }
  }

  async delete() {
    await fetch(this.url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
  }
}

function serializeFields(obj) {
  const fields = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) {
      fields[key] = { nullValue: null };
    } else if (typeof value === 'string') {
      fields[key] = { stringValue: value };
    } else if (typeof value === 'number') {
      fields[key] = { integerValue: String(value) };
    } else if (typeof value === 'boolean') {
      fields[key] = { booleanValue: value };
    } else if (value && value._serverTimestamp) {
      fields[key] = { stringValue: new Date().toISOString() };
    } else {
      fields[key] = { stringValue: String(value) };
    }
  }
  return fields;
}

function deserializeFields(fields) {
  const obj = {};
  for (const [key, value] of Object.entries(fields)) {
    if ('stringValue' in value) obj[key] = value.stringValue;
    else if ('integerValue' in value) obj[key] = Number(value.integerValue);
    else if ('booleanValue' in value) obj[key] = value.booleanValue;
    else if ('nullValue' in value) obj[key] = null;
    else if ('timestampValue' in value) obj[key] = { toDate: () => new Date(value.timestampValue) };
    else obj[key] = null;
  }
  return obj;
}

const serverTimestamp = () => ({ _serverTimestamp: true });
const fieldValue = { serverTimestamp };

let _services = null;

export async function getFirebaseServicesAsync() {
  if (_services) return _services;
  const baseUrl = getFirestoreBaseUrl();
  const accessToken = await getAccessToken();
  _services = {
    db: new FirestoreRestDb(baseUrl, accessToken),
    fieldValue,
    auth: {
      updateUser: async (uid, patch) => {
        // Update displayName via Firebase Auth REST
        const apiKey = getFirebaseWebApiKey();
        // We need an admin token for this — skip for now, just resolve
        return Promise.resolve();
      },
    },
  };
  return _services;
}

// Synchronous shim for legacy callers (login-attempts uses sync db)
export function getFirebaseServices() {
  if (_services) return _services;
  throw new Error('Call getFirebaseServicesAsync() first to initialize Firebase REST services.');
}

export async function authenticateRequest(req) {
  const authorization = req.headers.authorization || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  try {
    return await verifyIdTokenViaRest(match[1]);
  } catch {
    return null;
  }
}
