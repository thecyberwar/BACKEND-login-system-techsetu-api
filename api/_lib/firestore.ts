import { createSign } from 'node:crypto';

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

function getServiceAccount(): ServiceAccount {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured.');
  return JSON.parse(raw) as ServiceAccount;
}

async function getAccessToken(): Promise<string> {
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

  const sign = createSign('RSA-SHA256');
  sign.update(`${header}.${payload}`);
  const signature = sign.sign(sa.private_key.replace(/\\n/g, '\n'), 'base64url');
  const jwt = `${header}.${payload}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  });
  const data = await res.json() as { access_token?: string };
  if (!data.access_token) throw new Error('Could not get Firestore access token.');
  return data.access_token;
}

type FieldValue = Record<string, unknown>;

function toFirestore(obj: Record<string, unknown>): { fields: FieldValue } {
  const fields: FieldValue = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) fields[k] = { nullValue: null };
    else if (typeof v === 'string') fields[k] = { stringValue: v };
    else if (typeof v === 'number') fields[k] = Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    else if (typeof v === 'boolean') fields[k] = { booleanValue: v };
    else if ((v as Record<string,unknown>)._serverTimestamp) fields[k] = { timestampValue: new Date().toISOString() };
    else fields[k] = { stringValue: String(v) };
  }
  return { fields };
}

function fromFirestore(fields: FieldValue): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    const fv = v as Record<string, unknown>;
    if ('stringValue' in fv) obj[k] = fv.stringValue;
    else if ('integerValue' in fv) obj[k] = Number(fv.integerValue);
    else if ('doubleValue' in fv) obj[k] = fv.doubleValue;
    else if ('booleanValue' in fv) obj[k] = fv.booleanValue;
    else if ('timestampValue' in fv) obj[k] = { toDate: () => new Date(fv.timestampValue as string) };
    else obj[k] = null;
  }
  return obj;
}

export const serverTimestamp = () => ({ _serverTimestamp: true });

export class FirestoreDoc {
  private url: string;
  private token: string;

  constructor(baseUrl: string, token: string, collection: string, docId: string) {
    this.url = `${baseUrl}/${collection}/${docId}`;
    this.token = token;
  }

  async get(): Promise<{ exists: boolean; data: () => Record<string, unknown> | null }> {
    const res = await fetch(this.url, { headers: { Authorization: `Bearer ${this.token}` } });
    if (res.status === 404) return { exists: false, data: () => null };
    const raw = await res.json() as { fields?: FieldValue };
    return { exists: true, data: () => fromFirestore(raw.fields || {}) };
  }

  async set(data: Record<string, unknown>, options: { merge?: boolean } = {}): Promise<void> {
    const body = toFirestore(data);
    if (options.merge) {
      const mask = Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
      await fetch(`${this.url}?${mask}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } else {
      await fetch(this.url, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }
  }

  async delete(): Promise<void> {
    await fetch(this.url, { method: 'DELETE', headers: { Authorization: `Bearer ${this.token}` } });
  }
}

export class Firestore {
  private baseUrl: string;
  private token: string;

  constructor(projectId: string, token: string) {
    this.baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
    this.token = token;
  }

  collection(name: string) {
    return { doc: (id: string) => new FirestoreDoc(this.baseUrl, this.token, name, id) };
  }

  async runTransaction<T>(fn: (tx: Firestore) => Promise<T>): Promise<T> {
    return fn(this);
  }
}

let _db: Firestore | null = null;
let _tokenExpiry = 0;

export async function getDb(): Promise<Firestore> {
  if (_db && Date.now() < _tokenExpiry) return _db;
  const sa = getServiceAccount();
  const token = await getAccessToken();
  _db = new Firestore(sa.project_id, token);
  _tokenExpiry = Date.now() + 55 * 60 * 1000;
  return _db;
}
