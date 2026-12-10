import { mountNavbar } from '../../components/navbar/navbar.js';
import { createDashboardShell } from '../../components/dashboard-shell/dashboard-shell.js';
import { requireRole } from '../../scripts/guard.js';
import { logout } from '../../services/auth-service.js';

// Nothing is rendered until the session and role are verified.
const { user, profile } = await requireRole('student');

// The guard's auth watcher redirects to login once sign-out completes.
await mountNavbar('#navbar', { onLogout: logout });

document.querySelector('#app').replaceChildren(await createDashboardShell({
  eyebrow: 'Student dashboard',
  heading: `Welcome, ${profile.fullName}`,
  detailsTitle: 'Your details',
  details: [['Department', profile.department], ['Matric number', profile.matricNumber], ['Email', user.email]],
  sectionTitle: 'PHS lectures',
  sectionText: 'No lectures available yet. They will appear here.',
}));
