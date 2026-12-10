import { loadTemplate, loadStyles } from '../../scripts/main.js';
import { ROUTES } from '../../scripts/router.js';

const PUBLIC_LINKS = [
  { label: 'Log in', href: ROUTES.login },
  { label: 'Sign up', href: ROUTES.signup },
];

/** Public pages show links; dashboards pass `onLogout` to show a button. */
export async function mountNavbar(selector, { links = PUBLIC_LINKS, onLogout } = {}) {
  await loadStyles(new URL('./navbar.css', import.meta.url));
  const navbar = await loadTemplate(new URL('./navbar.html', import.meta.url));

  navbar.querySelector('[data-brand]').href = ROUTES.home;
  const nav = navbar.querySelector('[data-links]');

  if (onLogout) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'navbar__logout';
    button.textContent = 'Log out';
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Logging out…';
      try {
        await onLogout();
      } catch {
        button.disabled = false;
        button.textContent = 'Log out failed. Retry';
      }
    });
    nav.append(button);
  } else {
    for (const { label, href } of links) {
      const anchor = document.createElement('a');
      anchor.textContent = label;
      anchor.href = href;
      nav.append(anchor);
    }
  }
  document.querySelector(selector).replaceChildren(navbar);
}
