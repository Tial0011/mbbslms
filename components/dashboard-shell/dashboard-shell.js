import { loadTemplate, loadStyles } from '../../scripts/main.js';

/**
 * Shared dashboard layout. All values are inserted as text, never HTML.
 * Pass `sectionContent` (a Node) to replace the empty placeholder in the
 * second card, e.g. the student lecture list.
 */
export async function createDashboardShell({ eyebrow, heading, detailsTitle, details, sectionTitle, sectionText = '', sectionContent = null }) {
  await loadStyles(new URL('./dashboard-shell.css', import.meta.url));
  const shell = await loadTemplate(new URL('./dashboard-shell.html', import.meta.url));
  const set = (key, value) => { shell.querySelector(`[data-${key}]`).textContent = value; };

  set('eyebrow', eyebrow);
  set('heading', heading);
  set('details-title', detailsTitle);
  set('section-title', sectionTitle);

  const placeholder = shell.querySelector('[data-section-text]');
  if (sectionContent) placeholder.replaceWith(sectionContent);
  else placeholder.textContent = sectionText;

  for (const [term, value] of details) {
    const group = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = term;
    dd.textContent = value;
    group.append(dt, dd);
    shell.querySelector('[data-details]').append(group);
  }
  return shell;
}
