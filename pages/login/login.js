import { mountNavbar } from '../../components/navbar/navbar.js';
import { mountAuthLayout } from '../../components/auth-layout/auth-layout.js';
import { createAuthCard } from '../../components/auth-card/auth-card.js';
import { createNotice } from '../../components/notice/notice.js';
import { getCurrentUser, login, logout, resetPassword } from '../../services/auth-service.js';
import { fetchProfile } from '../../services/profile-service.js';
import { validateLogin, isEmail } from '../../services/validation.js';
import { friendlyError } from '../../services/errors.js';
import { ROUTES, dashboardFor, redirect } from '../../scripts/router.js';

await mountNavbar('#navbar');
const content = await mountAuthLayout('#app');

const signOutAndReload = async () => { await logout(); window.location.reload(); };

/** Send a signed-in user to their dashboard, or explain why we can't. */
async function enter(user) {
  const signOutAction = { label: 'Log out', secondary: true, onClick: signOutAndReload };
  let notice;
  try {
    const result = await fetchProfile(user.uid);
    if (result.status === 'ok') return redirect(dashboardFor(result.profile.role));

    notice = result.status === 'missing'
      ? {
          title: 'Your account setup is incomplete',
          message: `${user.email} has no profile yet. Students can finish registering now. Lecturer: your profile must be added in the Firebase console.`,
          actions: [{ label: 'Complete student registration', onClick: () => redirect(ROUTES.signup) }, signOutAction],
        }
      : {
          title: 'There is a problem with your account',
          message: `The profile for ${user.email} is not valid, so access is blocked. Contact your lecturer or site owner.`,
          actions: [signOutAction],
        };
  } catch (error) {
    notice = {
      title: 'Could not load your account',
      message: friendlyError(error),
      actions: [{ label: 'Try again', onClick: () => window.location.reload() }, signOutAction],
    };
  }
  content.replaceChildren(await createNotice(notice));
}

async function showForm() {
  const card = await createAuthCard({
    title: 'Welcome back',
    subtitle: 'Log in to continue.',
    fields: [
      { name: 'email', label: 'Email address', type: 'email', autocomplete: 'email' },
      { name: 'password', label: 'Password', type: 'password', autocomplete: 'current-password' },
    ],
    submitLabel: 'Log in',
    busyLabel: 'Logging in…',
    footer: { text: 'New student?', linkText: 'Create an account', href: ROUTES.signup },
    validate: validateLogin,
    describeError: friendlyError,
    onSubmit: async ({ email, password }) => enter(await login(email, password)),
    extra: {
      label: 'Forgot password?',
      onClick: async ({ form, setErrors, setStatus }) => {
        const email = form.elements.email.value.trim();
        setStatus();
        if (!isEmail(email)) return setErrors({ email: 'Enter your email here, then tap "Forgot password?".' });
        setErrors({});
        try {
          await resetPassword(email);
          setStatus('If an account exists for that email, a reset link is on its way. Check your spam folder too.', 'success');
        } catch (error) {
          setStatus(friendlyError(error));
        }
      },
    },
  });
  content.replaceChildren(card.element);
}

const user = await getCurrentUser();
await (user ? enter(user) : showForm());
