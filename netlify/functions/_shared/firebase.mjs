import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpError } from './http.mjs';

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new HttpError(503, 'server_not_configured', `Server configuration is missing ${name}.`);
  return value;
}

function getAdminApp() {
  const existing = getApps().find((app) => app.name === 'mbbslms-netlify');
  if (existing) return existing;

  const privateKey = requiredEnv('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n');
  return initializeApp({
    credential: cert({
      projectId: requiredEnv('FIREBASE_PROJECT_ID'),
      clientEmail: requiredEnv('FIREBASE_CLIENT_EMAIL'),
      privateKey,
    }),
    projectId: requiredEnv('FIREBASE_PROJECT_ID'),
  }, 'mbbslms-netlify');
}

let services;
function getAdminServices() {
  if (!services) {
    const app = getAdminApp();
    services = { auth: getAuth(app), db: getFirestore(app) };
  }
  return services;
}

export const db = new Proxy({}, {
  get(_target, property) {
    const firestore = getAdminServices().db;
    const value = firestore[property];
    return typeof value === 'function' ? value.bind(firestore) : value;
  },
});

export async function requireIdentity(request, allowedRoles) {
  const authorization = request.headers.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new HttpError(401, 'unauthenticated', 'Sign in to continue.');

  let token;
  try {
    token = await getAdminServices().auth.verifyIdToken(match[1], true);
  } catch (error) {
    if (['auth/argument-error', 'auth/id-token-expired', 'auth/id-token-revoked', 'auth/invalid-id-token', 'auth/user-disabled'].includes(error.code)) {
      throw new HttpError(401, 'unauthenticated', 'Your session has expired. Sign in again.');
    }
    throw error;
  }

  const profileSnapshot = await getAdminServices().db.collection('users').doc(token.uid).get();
  const profile = profileSnapshot.data();
  if (!profile || profile.uid !== token.uid || !allowedRoles.includes(profile.role)) {
    throw new HttpError(403, 'forbidden', 'You are not allowed to perform this action.');
  }
  return { uid: token.uid, token, profile };
}

export function timestampDate(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
