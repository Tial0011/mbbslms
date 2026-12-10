export function createLoadingIndicator(label = 'Loading…') {
  const container = document.createElement('div');
  container.className = 'loading-indicator';
  container.setAttribute('role', 'status');
  container.setAttribute('aria-live', 'polite');

  const spinner = document.createElement('span');
  spinner.className = 'loading-indicator__spinner';
  spinner.setAttribute('aria-hidden', 'true');

  const text = document.createElement('span');
  text.textContent = label;

  container.append(spinner, text);
  return container;
}
