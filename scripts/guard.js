/**
 * Protects a dashboard: needs a session AND the matching role in Firestore.
 * This controls what is shown. The real data protection is firestore.rules.
 */
import { getCurrentUser, watchAuth, logout } from '../services/auth-service.js';
import { fetchProfile } from '../services/profile-service.js';
import { friendlyError } from '../services/errors.js';
import { createNotice } from '../components/notice/notice.js';
import { ROUTES, dashboardFor, redirect } from './router.js';

const halt = () => new Promise(() => {});

export async function requireRole(role) {
  // Re-check if the browser restores this page from its back/forward cache.
  window.addEventListener('pageshow', (event) => event.persisted && window.location.reload());

  const user = await getCurrentUser();
  if (!user) { redirect(ROUTES.login); return halt(); }

  // Logging out (or switching account) in another tab also locks this one.
  watchAuth((current) => {
    if (current?.uid !== user.uid) redirect(ROUTES.login);
  });

  let result;
  try {
    result = await fetchProfile(user.uid);
  } catch (error) {
    document.querySelector('#app').replaceChildren(await createNotice({
      title: 'Could not load your account',
      message: friendlyError(error),
      actions: [
        { label: 'Try again', onClick: () => window.location.reload() },
        { label: 'Log out', secondary: true, onClick: logout },
      ],
    }));
    return halt();
  }

  // The login page explains missing or broken profiles.
  if (result.status !== 'ok') { redirect(ROUTES.login); return halt(); }
  if (result.profile.role !== role) { redirect(dashboardFor(result.profile.role)); return halt(); }
  return { user, profile: result.profile };
}
