import { loadTemplate, loadStyles } from '../../scripts/main.js';

/**
 * Create a labelled input. Pass `options` for a dropdown.
 * `name` is also the element id, so keep it unique on the page.
 */
export async function createInputField({ name, label, type = 'text', autocomplete, options, hint, value }) {
  await loadStyles(new URL('./input-field.css', import.meta.url));
  const field = await loadTemplate(new URL('./input-field.html', import.meta.url));
  const labelElement = field.querySelector('label');
  const toggle = field.querySelector('.input-field__toggle');
  const error = field.querySelector('.input-field__error');
  let control = field.querySelector('input');

  if (options) {
    const select = document.createElement('select');
    select.className = control.className;
    select.add(new Option(`Select ${label.toLowerCase()}`, ''));
    options.forEach((option) => select.add(new Option(option, option)));
    control.replaceWith(select);
    control = select;
  } else {
    control.type = type;
  }

  control.id = control.name = name;
  control.required = true;
  if (autocomplete) control.autocomplete = autocomplete;
  if (value) control.value = value;
  labelElement.htmlFor = name;
  labelElement.textContent = label;
  error.id = `${name}-error`;
  control.setAttribute('aria-describedby', error.id);

  if (hint) {
    const hintElement = field.querySelector('.input-field__hint');
    hintElement.textContent = hint;
    hintElement.hidden = false;
  }

  if (type === 'password') {
    control.dataset.password = '';
    toggle.hidden = false;
    toggle.setAttribute('aria-controls', name);
    toggle.addEventListener('click', () => {
      const show = control.type === 'password';
      control.type = show ? 'text' : 'password';
      toggle.textContent = show ? 'Hide' : 'Show';
      toggle.setAttribute('aria-pressed', String(show));
    });
  }
  return field;
}

/** Show or clear (empty message) a field's validation error. */
export function setFieldError(form, name, message = '') {
  const control = form.elements[name];
  const error = form.querySelector(`#${name}-error`);
  if (!control || !error) return;
  control.setAttribute('aria-invalid', String(Boolean(message)));
  error.textContent = message;
  error.hidden = !message;
}
