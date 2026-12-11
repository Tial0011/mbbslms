/** All Firebase Authentication calls. No UI code here. */
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail,
  signOut, deleteUser, onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { auth } from './firebase.js';
import { createStudentProfile } from './profile-service.js';
import { appError } from './errors.js';
import { clearStudentAudioCopies } from './student-audio-cache.js';

/** Resolves with the signed-in user (or null) once the saved session is restored. */
export async function getCurrentUser() {
  await auth.authStateReady();
  return auth.currentUser;
}

export const watchAuth = (callback) => onAuthStateChanged(auth, callback);

export async function registerStudent(details) {
  const { user } = await createUserWithEmailAndPassword(auth, details.email.trim(), details.password);
  try {
    await createStudentProfile(user, details);
  } catch (error) {
    if (error.code === 'app/matric-taken') {
      // Remove the half-made account so the same email can be used again.
      await deleteUser(user).catch(() => {});
      throw error;
    }
    // Keep the account: the signup page offers "complete your registration".
    throw appError('app/profile-incomplete', error);
  }
}

export async function login(email, password) {
  const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
  return user;
}

export async function logout() {
  const uid = auth.currentUser?.uid;
  await signOut(auth);
  if (!uid) return;
  try {
    await clearStudentAudioCopies(uid);
  } catch (error) {
    console.error('Could not clear offline lecture audio after sign-out:', error);
  }
}

export async function resetPassword(email) {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (error) {
    // Do not reveal whether an account exists.
    if (error.code !== 'auth/user-not-found') throw error;
  }
}
