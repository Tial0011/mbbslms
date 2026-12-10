import { loadTemplate, loadStyles } from '../../scripts/main.js';
import { createButton } from '../button/button.js';

/** A message card with action buttons, used for errors and recovery. */
export async function createNotice({ title, message, actions }) {
  await loadStyles(new URL('./notice.css', import.meta.url));
  const notice = await loadTemplate(new URL('./notice.html', import.meta.url));
  notice.querySelector('[data-title]').textContent = title;
  notice.querySelector('[data-message]').textContent = message;
  for (const action of actions) {
    notice.querySelector('[data-actions]').append(await createButton(action));
  }
  return notice;
}
