const AUTH_ERROR_MAP: Record<string, { code: string; status: number; message: string }> = {
  EMAIL_EXISTS: { code: 'auth/email-already-in-use', status: 409, message: 'An account already exists for this email.' },
  INVALID_EMAIL: { code: 'auth/invalid-email', status: 400, message: 'Please enter a valid email address.' },
  INVALID_LOGIN_CREDENTIALS: { code: 'auth/invalid-credential', status: 401, message: 'Invalid email or password.' },
  EMAIL_NOT_FOUND: { code: 'auth/invalid-credential', status: 401, message: 'Invalid email or password.' },
  INVALID_PASSWORD: { code: 'auth/invalid-credential', status: 401, message: 'Invalid email or password.' },
  USER_DISABLED: { code: 'auth/user-disabled', status: 403, message: 'Your account has been disabled.' },
  TOO_MANY_ATTEMPTS_TRY_LATER: { code: 'auth/too-many-requests', status: 429, message: 'Too many attempts. Try again in a few minutes.' },
  WEAK_PASSWORD: { code: 'auth/weak-password', status: 400, message: 'Password must be at least 6 characters.' },
  INVALID_REFRESH_TOKEN: { code: 'auth/invalid-refresh-token', status: 401, message: 'Session expired. Please sign in again.' },
  TOKEN_EXPIRED: { code: 'auth/invalid-refresh-token', status: 401, message: 'Session expired. Please sign in again.' },
  INVALID_GRANT: { code: 'auth/invalid-refresh-token', status: 401, message: 'Session expired. Please sign in again.' },
  OPERATION_NOT_ALLOWED: { code: 'auth/operation-not-allowed', status: 503, message: 'Email sign-in is not enabled.' },
  API_KEY_INVALID: { code: 'auth/internal-error', status: 503, message: 'Firebase is not configured correctly.' },
};

export class FirebaseAuthApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = 'FirebaseAuthApiError';
    this.code = code;
    this.status = status;
  }
}

export function getFirebaseWebApiKey(): string {
  const key = process.env.FIREBASE_WEB_API_KEY;
  if (!key) throw Object.assign(new Error('FIREBASE_WEB_API_KEY is not configured.'), { code: 'FIREBASE_WEB_API_KEY_NOT_CONFIGURED' });
  return key;
}

async function postFirebaseJson(url: URL, body: unknown, contentType = 'application/json'): Promise<Record<string, unknown>> {
  const response = await fetch(url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: contentType === 'application/json' ? JSON.stringify(body) : String(body),
  });
  const text = await response.text();
  let result: Record<string, unknown>;
  try { result = text ? JSON.parse(text) : {}; }
  catch (cause) { throw new Error(`Firebase returned invalid JSON (HTTP ${response.status}).`); }

  if (!response.ok) {
    const rawCode = (result.error as Record<string, string>)?.message?.split(':')[0]?.trim() || '';
    const mapped = AUTH_ERROR_MAP[rawCode];
    if (mapped) throw new FirebaseAuthApiError(mapped.code, mapped.status, mapped.message);
    throw new FirebaseAuthApiError('auth/internal-error', response.status >= 500 ? 503 : 400, 'Firebase could not complete the request.');
  }
  return result;
}

export function signInWithPassword(email: string, password: string) {
  const url = new URL('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword');
  url.searchParams.set('key', getFirebaseWebApiKey());
  return postFirebaseJson(url, { email, password, returnSecureToken: true });
}

export async function signUpWithPassword(email: string, password: string, displayName: string) {
  const key = getFirebaseWebApiKey();
  const signUpUrl = new URL('https://identitytoolkit.googleapis.com/v1/accounts:signUp');
  signUpUrl.searchParams.set('key', key);
  const account = await postFirebaseJson(signUpUrl, { email, password, returnSecureToken: true });
  if (!displayName) return account;
  const updateUrl = new URL('https://identitytoolkit.googleapis.com/v1/accounts:update');
  updateUrl.searchParams.set('key', key);
  return postFirebaseJson(updateUrl, { idToken: account.idToken, displayName, returnSecureToken: true });
}

export function refreshFirebaseToken(refreshToken: string) {
  const url = new URL('https://securetoken.googleapis.com/v1/token');
  url.searchParams.set('key', getFirebaseWebApiKey());
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken });
  return postFirebaseJson(url, body.toString(), 'application/x-www-form-urlencoded');
}

export async function verifyIdToken(idToken: string): Promise<{ uid: string; email: string; name: string } | null> {
  try {
    const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${getFirebaseWebApiKey()}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    const data = await res.json() as { users?: Array<{ localId: string; email: string; displayName: string }> };
    if (!res.ok || !data.users?.length) return null;
    const u = data.users[0];
    return { uid: u.localId, email: u.email || '', name: u.displayName || '' };
  } catch { return null; }
}
