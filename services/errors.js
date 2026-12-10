/** Turns Firebase error codes into messages a student can act on. */
const MESSAGES = {
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/wrong-password': 'Incorrect email or password.',
  'auth/user-not-found': 'Incorrect email or password.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/user-disabled': 'This account has been disabled. Contact your lecturer.',
  'auth/email-already-in-use': 'That email already has an account. Log in instead.',
  'auth/weak-password': 'Choose a stronger password.',
  'auth/password-does-not-meet-requirements': 'Your password does not meet the requirements. Make it longer.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/network-request-failed': 'Network problem. Check your connection and try again.',
  'auth/operation-not-allowed': 'Email sign-in is not enabled for this site yet.',
  'app/matric-taken': 'This matric number is already registered. If it is yours, contact your lecturer.',
  'app/timeout': 'The server took too long. Check your connection and try again.',
  'unavailable': 'Cannot reach the server. Check your connection and try again.',
  'permission-denied': 'The server refused this request. Contact your lecturer.',
};

export function friendlyError(error) {
  return MESSAGES[error?.code] ?? 'Something went wrong. Please try again.';
}

export function appError(code, cause) {
  return Object.assign(new Error(code, { cause }), { code });
}
