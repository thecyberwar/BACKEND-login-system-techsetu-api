const AUTH_ERROR_MAP = {
  EMAIL_EXISTS: {
    code: 'auth/email-already-in-use',
    status: 409,
    message: 'An account already exists for this email.',
  },
  INVALID_EMAIL: {
    code: 'auth/invalid-email',
    status: 400,
    message: 'Please enter a valid email address.',
  },
  INVALID_LOGIN_CREDENTIALS: {
    code: 'auth/invalid-credential',
    status: 401,
    message: 'Invalid email or password.',
  },
  EMAIL_NOT_FOUND: {
    code: 'auth/invalid-credential',
    status: 401,
    message: 'Invalid email or password.',
  },
  INVALID_PASSWORD: {
    code: 'auth/invalid-credential',
    status: 401,
    message: 'Invalid email or password.',
  },
  USER_DISABLED: {
    code: 'auth/user-disabled',
    status: 403,
    message: 'Your account has been disabled. Please contact support.',
  },
  TOO_MANY_ATTEMPTS_TRY_LATER: {
    code: 'auth/too-many-requests',
    status: 429,
    message: 'Too many failed login attempts. Please try again in a few minutes.',
  },
  WEAK_PASSWORD: {
    code: 'auth/weak-password',
    status: 400,
    message: 'Password must be at least 6 characters.',
  },
  INVALID_REFRESH_TOKEN: {
    code: 'auth/invalid-refresh-token',
    status: 401,
    message: 'Your login session expired. Please sign in again.',
  },
  TOKEN_EXPIRED: {
    code: 'auth/invalid-refresh-token',
    status: 401,
    message: 'Your login session expired. Please sign in again.',
  },
  INVALID_GRANT: {
    code: 'auth/invalid-refresh-token',
    status: 401,
    message: 'Your login session expired. Please sign in again.',
  },
  OPERATION_NOT_ALLOWED: {
    code: 'auth/operation-not-allowed',
    status: 503,
    message: 'Email and password sign-in is not enabled for this project.',
  },
  API_KEY_INVALID: {
    code: 'auth/internal-error',
    status: 503,
    message: 'Firebase Authentication is not configured correctly.',
  },
};

export class FirebaseAuthApiError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = 'FirebaseAuthApiError';
    this.code = code;
    this.status = status;
  }
}

export function getFirebaseWebApiKey() {
  const apiKey = process.env.FIREBASE_WEB_API_KEY;
  if (!apiKey) {
    const error = new Error('FIREBASE_WEB_API_KEY is not configured.');
    error.code = 'FIREBASE_WEB_API_KEY_NOT_CONFIGURED';
    throw error;
  }
  return apiKey;
}

async function postFirebaseJson(url, body, contentType = 'application/json') {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: contentType === 'application/json' ? JSON.stringify(body) : body,
  });
  const responseText = await response.text();
  let result;
  try {
    result = responseText ? JSON.parse(responseText) : {};
  } catch (cause) {
    throw new Error(`Firebase Authentication returned invalid JSON (HTTP ${response.status}).`, {
      cause,
    });
  }

  if (!response.ok) {
    const rawCode = result.error?.message?.split(':')[0]?.trim() || '';
    const mapped = AUTH_ERROR_MAP[rawCode];
    if (mapped) {
      throw new FirebaseAuthApiError(mapped.code, mapped.status, mapped.message);
    }
    throw new FirebaseAuthApiError(
      'auth/internal-error',
      response.status >= 500 ? 503 : 400,
      'Firebase Authentication could not complete the request.'
    );
  }
  return result;
}

export function signInWithPassword(email, password) {
  const apiKey = getFirebaseWebApiKey();
  const url = new URL('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword');
  url.searchParams.set('key', apiKey);
  return postFirebaseJson(url, { email, password, returnSecureToken: true });
}

export async function signUpWithPassword(email, password, displayName) {
  const apiKey = getFirebaseWebApiKey();
  const signUpUrl = new URL('https://identitytoolkit.googleapis.com/v1/accounts:signUp');
  signUpUrl.searchParams.set('key', apiKey);
  const account = await postFirebaseJson(signUpUrl, {
    email,
    password,
    returnSecureToken: true,
  });

  if (!displayName) return account;

  const updateUrl = new URL('https://identitytoolkit.googleapis.com/v1/accounts:update');
  updateUrl.searchParams.set('key', apiKey);
  return postFirebaseJson(updateUrl, {
    idToken: account.idToken,
    displayName,
    returnSecureToken: true,
  });
}

export function refreshFirebaseToken(refreshToken) {
  const apiKey = getFirebaseWebApiKey();
  const url = new URL('https://securetoken.googleapis.com/v1/token');
  url.searchParams.set('key', apiKey);
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
  return postFirebaseJson(url, body.toString(), 'application/x-www-form-urlencoded');
}
