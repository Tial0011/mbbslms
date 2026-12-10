import { loadTemplate, loadStyles } from '../../scripts/main.js';

export async function createButton({ label, type = 'button', secondary = false, onClick } = {}) {
  await loadStyles(new URL('./button.css', import.meta.url));
  const button = await loadTemplate(new URL('./button.html', import.meta.url));
  button.querySelector('[data-label]').textContent = label;
  button.type = type;
  button.classList.toggle('button--secondary', secondary);
  if (onClick) button.addEventListener('click', onClick);
  return button;
}

/** Show a spinner and block clicks while work is in progress. */
export function setLoading(button, loading, label) {
  button.disabled = loading;
  button.setAttribute('aria-busy', String(loading));
  button.querySelector('[data-label]').textContent = label;
}
