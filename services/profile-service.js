/** Firestore access for users/{uid} and matricNumbers/{key}. */
import { doc, getDocFromServer, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { db } from './firebase.js';
import { DEPARTMENTS, normalizeMatric, matricKey } from './validation.js';
import { appError } from './errors.js';

const TIMEOUT_MS = 15000;

/** Firestore writes wait forever when offline, so give up after a while. */
function withTimeout(promise) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(appError('app/timeout')), TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function isValid(profile) {
  if (typeof profile.fullName !== 'string' || !profile.fullName.trim()) return false;
  if (profile.role === 'lecturer') return true;
  return profile.role === 'student'
    && DEPARTMENTS.includes(profile.department)
    && Boolean(profile.matricNumber);
}

/** Always asks the server, so a cached or edited copy is never trusted. */
export async function fetchProfile(uid) {
  const snapshot = await withTimeout(getDocFromServer(doc(db, 'users', uid)));
  if (!snapshot.exists()) return { status: 'missing' };
  const profile = snapshot.data();
  return isValid(profile) ? { status: 'ok', profile } : { status: 'invalid' };
}

/** Writes the profile and claims the matric number in one atomic batch. */
export async function createStudentProfile(user, { fullName, matricNumber, department }) {
  const key = matricKey(matricNumber);
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', user.uid), {
    uid: user.uid,
    fullName: fullName.trim().replace(/\s+/g, ' '),
    matricNumber: normalizeMatric(matricNumber),
    department,
    email: user.email,
    role: 'student',
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'matricNumbers', key), { uid: user.uid, createdAt: serverTimestamp() });

  try {
    await withTimeout(batch.commit());
  } catch (error) {
    if (error.code === 'permission-denied') {
      const claim = await withTimeout(getDocFromServer(doc(db, 'matricNumbers', key)));
      if (claim.exists() && claim.data().uid !== user.uid) throw appError('app/matric-taken', error);
    }
    throw error;
  }
}
