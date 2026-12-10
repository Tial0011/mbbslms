import { auth } from './firebase.js';

const FUNCTION_ROOT = '/.netlify/functions';

/** Calls a Netlify Function with the signed-in user's ID token. */
export async function request(name, { method = 'GET', query = '', body } = {}) {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new Error('Your session has expired. Sign in again.');

  const response = await fetch(`${FUNCTION_ROOT}/${name}${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${await user.getIdToken()}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('The server returned an unreadable response. Please try again.');
  }
  if (!response.ok) {
    const error = new Error(payload.error?.message || 'The request could not be completed.');
    error.code = payload.error?.code || 'request_failed';
    error.status = response.status;
    throw error;
  }
  return payload;
}
