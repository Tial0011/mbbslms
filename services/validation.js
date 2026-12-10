/** Pure input rules. firestore.rules enforces the profile rules on the server. */
export const DEPARTMENTS = ['MBBS', 'BDS'];
export const PASSWORD_MIN = 8;

/** " unimed / 21 - 0042 " -> "UNIMED/21/0042" */
export function normalizeMatric(value) {
  return String(value)
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[\\/._-]+/g, '/')
    .replace(/^\/|\/$/g, '');
}

/** Uniqueness key: separators are ignored, so formatting can't bypass it. */
export const matricKey = (value) => normalizeMatric(value).replace(/[^A-Z0-9]/g, '');

export const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Returns { fieldName: message } for the student profile fields. */
export function validateProfile({ fullName, matricNumber, department }) {
  const errors = {};
  const name = fullName.trim();
  const matric = normalizeMatric(matricNumber);
  if (name.length < 3 || name.length > 100) errors.fullName = 'Enter your full name.';
  if (matric.length < 4 || matric.length > 30 || !/^[A-Z0-9]+(\/[A-Z0-9]+)*$/.test(matric) || !/\d/.test(matric)) {
    errors.matricNumber = 'Enter a valid matric number (letters, numbers and / only).';
  }
  if (!DEPARTMENTS.includes(department)) errors.department = 'Choose MBBS or BDS.';
  return errors;
}

export function validateSignup(values) {
  const errors = validateProfile(values);
  if (!isEmail(values.email.trim())) errors.email = 'Enter a valid email address.';
  if (values.password.length < PASSWORD_MIN) errors.password = `Use at least ${PASSWORD_MIN} characters.`;
  if (!values.confirmPassword) errors.confirmPassword = 'Confirm your password.';
  else if (values.password !== values.confirmPassword) errors.confirmPassword = 'Passwords do not match.';
  return errors;
}

export function validateLogin({ email, password }) {
  const errors = {};
  if (!isEmail(email.trim())) errors.email = 'Enter a valid email address.';
  if (!password) errors.password = 'Enter your password.';
  return errors;
}
