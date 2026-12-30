import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

let services;

export function getFirebaseServices() {
  if (services) return services;

  const rawCredentials = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawCredentials) {
    const error = new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured.');
    error.code = 'FIREBASE_NOT_CONFIGURED';
    throw error;
  }

  let credentials;
  try {
    credentials = JSON.parse(rawCredentials);
  } catch {
    const error = new Error('FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON.');
    error.code = 'FIREBASE_INVALID_CONFIGURATION';
    throw error;
  }

  if (!credentials.project_id || !credentials.client_email || !credentials.private_key) {
    const error = new Error('Firebase service-account JSON is missing required fields.');
    error.code = 'FIREBASE_INVALID_CONFIGURATION';
    throw error;
  }

  const app =
    getApps().find((candidate) => candidate.name === 'tech-setu-login-api') ||
    initializeApp(
      {
        credential: cert({
          ...credentials,
          private_key: credentials.private_key.replace(/\\n/g, '\n'),
        }),
        projectId: credentials.project_id,
      },
      'tech-setu-login-api'
    );

  services = {
    auth: getAuth(app),
    db: getFirestore(app),
    fieldValue: FieldValue,
  };
  return services;
}

export async function authenticateRequest(req) {
  const authorization = req.headers.authorization || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  const { auth } = getFirebaseServices();
  try {
    return await auth.verifyIdToken(match[1], true);
  } catch (error) {
    if (typeof error?.code === 'string' && error.code.startsWith('auth/')) return null;
    throw error;
  }
}
