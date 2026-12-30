import { createHash } from 'node:crypto';

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

const EMPTY_STATE = Object.freeze({ failedAttempts: 0, lockedUntil: 0 });

function getAttemptRef(db, email) {
  const emailHash = createHash('sha256')
    .update(email.trim().toLowerCase())
    .digest('hex');
  return db.collection('authLoginAttempts').doc(emailHash);
}

function readState(data, now) {
  if (!data) return EMPTY_STATE;
  const failedAttempts = Number(data.failedAttempts);
  const lockedUntil = Number(data.lockedUntil);
  if (
    !Number.isInteger(failedAttempts) ||
    failedAttempts < 0 ||
    !Number.isFinite(lockedUntil)
  ) {
    throw new Error('Login attempt storage contains invalid data.');
  }
  if (lockedUntil > 0 && lockedUntil <= now) return EMPTY_STATE;
  return { failedAttempts, lockedUntil };
}

export async function getLoginAttemptState(db, email, now = Date.now()) {
  const ref = getAttemptRef(db, email);
  const snapshot = await ref.get();
  const state = readState(snapshot.exists ? snapshot.data() : null, now);
  if (snapshot.exists && state.failedAttempts === 0 && state.lockedUntil === 0) {
    await ref.delete();
  }
  return state;
}

export async function recordLoginFailure(db, email, now = Date.now()) {
  const ref = getAttemptRef(db, email);
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = readState(snapshot.exists ? snapshot.data() : null, now);
    if (current.lockedUntil > now) return current;

    const failedAttempts = Math.min(current.failedAttempts + 1, MAX_LOGIN_ATTEMPTS);
    const state = {
      failedAttempts,
      lockedUntil: failedAttempts >= MAX_LOGIN_ATTEMPTS ? now + LOGIN_LOCKOUT_MS : 0,
    };
    transaction.set(ref, state);
    return state;
  });
}

export async function clearLoginAttempts(db, email) {
  await getAttemptRef(db, email).delete();
}
