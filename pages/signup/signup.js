import { createAuthCard } from '../../components/auth-card/auth-card.js';
import { createNotice } from '../../components/notice/notice.js';
import { getCurrentUser, registerStudent, logout } from '../../services/auth-service.js';
import { fetchProfile, createStudentProfile } from '../../services/profile-service.js';
import { DEPARTMENTS, PASSWORD_MIN, validateSignup, validateProfile } from '../../services/validation.js';
import { friendlyError } from '../../services/errors.js';
import { ROUTES, dashboardFor, redirect } from '../../scripts/router.js';

const PROFILE_FIELDS = [
  { name: 'fullName', label: 'Full name', autocomplete: 'name' },
  { name: 'matricNumber', label: 'Matric number' },
  { name: 'department', label: 'Department', options: DEPARTMENTS },
];

const goToDashboard = () => redirect(ROUTES.studentDashboard);

function showMatricError(card, error) {
  if (error.code !== 'app/matric-taken') throw error;
  card.setErrors({ matricNumber: friendlyError(error) });
}

/** New student: create the account and the profile. */
async function showSignup(content, titleLevel) {
  const card = await createAuthCard({
    title: 'Create your student account',
    titleLevel,
    subtitle: '200-level MBBS and BDS students.',
    fields: [
      ...PROFILE_FIELDS,
      { name: 'email', label: 'Email address', type: 'email', autocomplete: 'email' },
      { name: 'password', label: 'Password', type: 'password', autocomplete: 'new-password', hint: `At least ${PASSWORD_MIN} characters.` },
      { name: 'confirmPassword', label: 'Confirm password', type: 'password', autocomplete: 'new-password' },
    ],
    submitLabel: 'Create account',
    busyLabel: 'Creating account…',
    footer: { text: 'Already registered?', linkText: 'Log in', href: ROUTES.login },
    validate: validateSignup,
    describeError: friendlyError,
    onSubmit: async (values) => {
      try {
        await registerStudent(values);
        goToDashboard();
      } catch (error) {
        // The account exists but the profile does not: switch to recovery.
        const stillSignedIn = await getCurrentUser();
        if (stillSignedIn) {
          const reason = friendlyError(error.code === 'app/profile-incomplete' ? error.cause : error);
          return showCompletion(content, stillSignedIn, values, `Your account was created, but your profile was not saved. ${reason}`, titleLevel);
        }
        showMatricError(card, error);
      }
    },
  });
  content.replaceChildren(card.element);
}

/** Recovery: signed in already, only the profile is missing. */
async function showCompletion(content, user, previous = {}, message = '', titleLevel = 1) {
  const card = await createAuthCard({
    title: 'Complete your registration',
    titleLevel,
    subtitle: `Signed in as ${user.email}`,
    fields: PROFILE_FIELDS.map((field) => ({ ...field, value: previous[field.name] })),
    submitLabel: 'Save my profile',
    busyLabel: 'Saving…',
    footer: {
      text: 'Not you?',
      linkText: 'Log out',
      onClick: async () => { await logout(); window.location.reload(); },
    },
    validate: validateProfile,
    describeError: friendlyError,
    onSubmit: async (values) => {
      // An earlier slow write may have succeeded after all.
      if ((await fetchProfile(user.uid)).status === 'ok') return goToDashboard();
      try {
        await createStudentProfile(user, values);
        goToDashboard();
      } catch (error) {
        showMatricError(card, error);
      }
    },
  });
  card.setStatus(message);
  content.replaceChildren(card.element);
}

export async function mountSignup(content, { titleLevel = 1 } = {}) {
  const user = await getCurrentUser();
  if (!user) return showSignup(content, titleLevel);
  try {
    const result = await fetchProfile(user.uid);
    if (result.status === 'ok') return redirect(dashboardFor(result.profile.role));
    if (result.status === 'invalid') return redirect(ROUTES.login);
    return showCompletion(content, user, {}, '', titleLevel);
  } catch (error) {
    content.replaceChildren(await createNotice({
      title: 'Could not load your account',
      message: friendlyError(error),
      actions: [{ label: 'Try again', onClick: () => window.location.reload() }],
    }));
  }
}
