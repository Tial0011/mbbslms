import { loadTemplate, loadStyles } from '../../scripts/main.js';
import { createInputField, setFieldError } from '../input-field/input-field.js';
import { createButton, setLoading } from '../button/button.js';

/**
 * A form card. Handles validation display, the loading state and
 * double-submit protection. The page supplies the behaviour:
 *   validate(values) -> { field: message }
 *   onSubmit(values) -> Promise (throw to show an error)
 */
export async function createAuthCard({
  title, subtitle, titleLevel = 1, fields, submitLabel, busyLabel, footer, extra, validate, onSubmit, describeError,
}) {
  await loadStyles(new URL('./auth-card.css', import.meta.url));
  const card = await loadTemplate(new URL('./auth-card.html', import.meta.url));
  const form = card.querySelector('[data-form]');
  const status = card.querySelector('[data-status]');

  const titleElement = card.querySelector('[data-title]');
  if (titleLevel === 2) {
    const heading = document.createElement('h2');
    heading.className = titleElement.className;
    heading.dataset.title = '';
    titleElement.replaceWith(heading);
    heading.textContent = title;
  } else {
    titleElement.textContent = title;
  }
  card.querySelector('[data-subtitle]').textContent = subtitle;

  for (const field of fields) form.append(await createInputField(field));

  const api = {
    element: card,
    form,
    setStatus(message = '', type = 'error') {
      status.textContent = message;
      status.dataset.type = type;
      status.hidden = !message;
    },
    setErrors(errors) {
      fields.forEach(({ name }) => setFieldError(form, name, errors[name]));
      form.elements[Object.keys(errors)[0]]?.focus();
    },
  };

  // Optional text button, e.g. "Forgot password?"
  if (extra) {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'auth-card__link';
    link.textContent = extra.label;
    link.addEventListener('click', async () => {
      link.disabled = true;
      await extra.onClick(api);
      link.disabled = false;
    });
    form.append(link);
  }

  const submit = await createButton({ label: submitLabel, type: 'submit' });
  form.append(submit);

  let busy = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(form));
    const errors = validate(values);
    api.setStatus();
    api.setErrors(errors);
    if (Object.keys(errors).length) return;

    busy = true;
    setLoading(submit, true, busyLabel);
    try {
      await onSubmit(values, api);
    } catch (error) {
      api.setStatus(describeError(error));
    } finally {
      busy = false;
      setLoading(submit, false, submitLabel);
    }
  });

  if (footer) {
    const action = document.createElement(footer.href ? 'a' : 'button');
    if (footer.href) action.href = footer.href;
    else { action.type = 'button'; action.addEventListener('click', footer.onClick); }
    action.textContent = footer.linkText;
    card.querySelector('[data-footer]').append(`${footer.text} `, action);
  }
  return api;
}
