/**
 * Shared helpers for loading component templates and styles.
 * Components import loadTemplate/loadStyles from here.
 */

const templates = new Map();
const styles = new Map();

/** Fetch a component's HTML once and return a fresh copy of its root element. */
export async function loadTemplate(url) {
  const key = url.toString();
  if (!templates.has(key)) {
    const response = await fetch(key);
    if (!response.ok) throw new Error(`Could not load template: ${key}`);
    const template = document.createElement('template');
    template.innerHTML = (await response.text()).trim();
    templates.set(key, template);
  }
  return templates.get(key).content.firstElementChild.cloneNode(true);
}

/** Add a component stylesheet to <head> once and wait for it to load. */
export function loadStyles(url) {
  const key = url.toString();
  if (!styles.has(key)) {
    styles.set(key, new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = key;
      link.onload = link.onerror = () => resolve();
      document.head.append(link);
    }));
  }
  return styles.get(key);
}
