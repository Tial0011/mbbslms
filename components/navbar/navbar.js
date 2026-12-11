import { loadTemplate, loadStyles } from '../../scripts/main.js';
import { ROUTES } from '../../scripts/router.js';

const PUBLIC_LINKS = [
  { label: 'Log in', href: ROUTES.login },
  { label: 'Sign up', href: ROUTES.signup },
];

/** Public pages show links; dashboards pass `onLogout` to show a button. */
export async function mountNavbar(selector, { links = PUBLIC_LINKS, onLogout, variant = 'default', backLink } = {}) {
  await loadStyles(new URL('./navbar.css', import.meta.url));
  const navbar = await loadTemplate(new URL('./navbar.html', import.meta.url));

  navbar.querySelector('[data-brand]').href = ROUTES.home;
  if (variant === 'student') {
    document.body.classList.add('student-learning-ui');
    navbar.classList.add('navbar--student');
    const mark = document.createElement('span');
    mark.className = 'navbar__brand-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = 'P';
    const copy = document.createElement('span');
    copy.className = 'navbar__brand-copy';
    const title = document.createElement('strong');
    title.textContent = 'PHS LMS';
    const subtitle = document.createElement('small');
    subtitle.textContent = 'Student learning space';
    copy.append(title, subtitle);
    navbar.querySelector('[data-brand]').replaceChildren(mark, copy);
  }
  const nav = navbar.querySelector('[data-links]');

  if (backLink) {
    const back = document.createElement('a');
    back.className = 'navbar__back';
    back.href = backLink.href;
    back.textContent = backLink.label || 'Back';
    nav.append(back);
  }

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
