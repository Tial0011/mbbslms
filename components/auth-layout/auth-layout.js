import { loadTemplate, loadStyles } from '../../scripts/main.js';

/** Put the branded two-column layout in `selector`; returns the content slot. */
export async function mountAuthLayout(selector) {
  await loadStyles(new URL('./auth-layout.css', import.meta.url));
  const layout = await loadTemplate(new URL('./auth-layout.html', import.meta.url));
  document.querySelector(selector).replaceChildren(layout);
  return layout.querySelector('[data-content]');
}
