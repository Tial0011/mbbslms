import { loadStyles } from '../../scripts/main.js';
import { el } from '../../scripts/dom.js';

/**
 * Renders lecture PDF slides into a canvas so the pages can be turned, zoomed
 * and shown full screen without the browser's own PDF viewer.
 *
 * The slides are downloaded once, up front. Signed Cloudinary links expire
 * after a minute, so the bytes (not the link) are what we keep.
 */
const PDFJS_VERSION = '4.10.38';
const PDFJS_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/`;
const MAX_CANVAS_EDGE = 5000;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;

function button(label, className = 'slides__button') {
  const node = el('button', className, label);
  node.type = 'button';
  return node;
}

export async function createSlideViewer({
  url,
  format = 'pdf',
  title = 'Lecture slides',
  startPage = 1,
  refreshUrl = null,
  onPageChange = () => {},
  onStatus = () => {},
}) {
  await loadStyles(new URL('./slide-viewer.css', import.meta.url));

  const root = el('section', 'slides');
  root.setAttribute('aria-label', 'Lecture slides');

  const bar = el('div', 'slides__bar');
  const pager = el('div', 'slides__group');
  const prev = button('‹ Prev');
  const counter = el('span', 'slides__counter');
  const pageLabel = el('span', '', '1');
  const countLabel = el('span', '', '–');
  counter.append(pageLabel, el('span', 'slides__counter-sep', '/'), countLabel);
  const next = button('Next ›');
  pager.append(prev, counter, next);

  const zoomGroup = el('div', 'slides__group');
  const zoomOut = button('−', 'slides__button slides__button--icon');
  const zoomLabel = el('span', 'slides__zoom', '100%');
  const zoomIn = button('+', 'slides__button slides__button--icon');
  const fitButton = button('Fit page', 'slides__button slides__button--ghost');
  const fullButton = button('Full screen', 'slides__button slides__button--ghost');
  zoomGroup.append(zoomOut, zoomLabel, zoomIn, fitButton, fullButton);

  const fileGroup = el('div', 'slides__group');
  const download = el('a', 'slides__button slides__button--ghost', 'Download');
  download.download = `${title}.pdf`;
  download.rel = 'noopener';
  download.hidden = true;
  fileGroup.append(download);

  prev.setAttribute('aria-label', 'Previous slide');
  next.setAttribute('aria-label', 'Next slide');
  zoomOut.setAttribute('aria-label', 'Zoom out');
  zoomIn.setAttribute('aria-label', 'Zoom in');

  bar.append(pager, zoomGroup, fileGroup);

  const stage = el('div', 'slides__stage');
  const status = el('p', 'slides__status', 'Loading slides…');
  const canvas = el('canvas', 'slides__canvas');
  canvas.hidden = true;
  const fallback = el('div', 'slides__fallback');
  fallback.hidden = true;
  stage.append(status, canvas, fallback);
  root.append(bar, stage);

  const readOnly = format !== 'pdf';
  root.classList.toggle('slides--document', readOnly);
  for (const control of [prev, next, zoomOut, zoomIn, fitButton]) control.disabled = readOnly;
  fullButton.disabled = readOnly;

  let pdf = null;
  let pageNumber = 1;
  let pageCount = 0;
  let zoom = 1;
  // 'auto' fits a whole landscape slide, but widens a portrait page so the
  // text is as large as the screen allows.
  let fitMode = 'auto';
  let pagePortrait = false;
  let renderTask = null;
  let renderToken = 0;
  let objectUrl = '';
  let observer = null;
  let resizeTimer = 0;
  let destroyed = false;

  function setStatus(message) {
    status.textContent = message;
    status.hidden = !message;
    onStatus(message);
  }

  function showFallback(message, linkUrl) {
    setStatus('');
    canvas.hidden = true;
    fallback.replaceChildren(el('p', '', message));
    if (linkUrl) {
      const anchor = el('a', 'slides__button', 'Open the file');
      anchor.href = linkUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener';
      anchor.textContent = format === 'pdf' ? 'Open the PDF' : `Open the ${format.toUpperCase()} file`;
      fallback.append(anchor);
    }
    fallback.hidden = false;
  }

  function currentFit() {
    if (fitMode !== 'auto') return fitMode;
    return pagePortrait ? 'width' : 'page';
  }

  function updatePager() {
    pageLabel.textContent = pdf ? String(pageNumber) : '–';
    countLabel.textContent = pdf ? String(pageCount) : '–';
    prev.disabled = readOnly || !pdf || pageNumber <= 1;
    next.disabled = readOnly || !pdf || pageNumber >= pageCount;
    zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    fitButton.textContent = currentFit() === 'width' ? 'Fit page' : 'Fit width';
    onPageChange(pageNumber, pageCount);
  }

  async function renderCurrent() {
    if (!pdf || destroyed) return;
    const token = ++renderToken;
    const pdfPage = await pdf.getPage(pageNumber);
    if (token !== renderToken || destroyed) return;

    const base = pdfPage.getViewport({ scale: 1 });
    const style = getComputedStyle(stage);
    const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const availableWidth = Math.max(140, stage.clientWidth - padX);
    const availableHeight = Math.max(140, stage.clientHeight - padY);
    pagePortrait = base.height > base.width;
    const widthScale = availableWidth / base.width;
    const fitted = currentFit() === 'width'
      ? widthScale
      : Math.min(widthScale, availableHeight / base.height);
    const limit = MAX_CANVAS_EDGE / Math.max(base.width, base.height);
    const scale = Math.max(0.1, Math.min(fitted * zoom, limit));
    const viewport = pdfPage.getViewport({ scale });
    const ratio = Math.min(2, window.devicePixelRatio || 1);

    canvas.width = Math.floor(viewport.width * ratio);
    canvas.height = Math.floor(viewport.height * ratio);
    canvas.style.width = `${Math.round(viewport.width)}px`;
    canvas.style.height = `${Math.round(viewport.height)}px`;
    canvas.hidden = false;
    status.hidden = true;

    if (renderTask) {
      try { renderTask.cancel(); } catch { /* already finished */ }
    }
    const context = canvas.getContext('2d', { alpha: false });
    renderTask = pdfPage.render({
      canvasContext: context,
      viewport,
      transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0],
    });
    try {
      await renderTask.promise;
    } catch (error) {
      if (error?.name !== 'RenderingCancelledException') throw error;
    }
    renderTask = null;
    updatePager();
  }

  function safeRender() {
    renderCurrent().catch((error) => {
      if (destroyed) return;
      console.error('Slide rendering failed:', error);
      showFallback('This slide could not be drawn. Open the file instead.', objectUrl || url);
    });
  }

  function goTo(nextPage) {
    const target = Math.min(pageCount, Math.max(1, nextPage));
    if (!pdf || target === pageNumber) return;
    pageNumber = target;
    updatePager();
    safeRender();
  }

  prev.addEventListener('click', () => goTo(pageNumber - 1));
  next.addEventListener('click', () => goTo(pageNumber + 1));

  zoomIn.addEventListener('click', () => {
    zoom = Math.min(MAX_ZOOM, Math.round(zoom * 1.2 * 100) / 100);
    updatePager();
    safeRender();
  });
  zoomOut.addEventListener('click', () => {
    zoom = Math.max(MIN_ZOOM, Math.round((zoom / 1.2) * 100) / 100);
    updatePager();
    safeRender();
  });
  fitButton.addEventListener('click', () => {
    fitMode = currentFit() === 'width' ? 'page' : 'width';
    zoom = 1;
    updatePager();
    safeRender();
  });
  fullButton.addEventListener('click', () => {
    if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
    else root.requestFullscreen?.().catch(() => {});
  });

  const previousButtons = (event) => ['ArrowLeft', 'PageUp'].includes(event.key);
  const nextButtons = (event) => ['ArrowRight', 'PageDown'].includes(event.key);
  function onKeyDown(event) {
    if (readOnly || !pdf || destroyed) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const tag = event.target?.tagName;
    if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(tag)) return;
    if (previousButtons(event)) { event.preventDefault(); goTo(pageNumber - 1); }
    else if (nextButtons(event)) { event.preventDefault(); goTo(pageNumber + 1); }
    else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomIn.click(); }
    else if (event.key === '-') { event.preventDefault(); zoomOut.click(); }
  }
  document.addEventListener('keydown', onKeyDown);

  // Re-fit when the window, the fullscreen state or the layout changes.
  observer = new ResizeObserver(() => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => { if (pdf) safeRender(); }, 120);
  });
  observer.observe(stage);

  /** Read the file while reporting how much has arrived. */
  async function downloadSlides(source) {
    const response = await fetch(source, { cache: 'no-store' });
    if (!response.ok) return { response };
    const total = Number(response.headers.get('content-length')) || 0;
    if (!response.body || !total) return { response, bytes: new Uint8Array(await response.arrayBuffer()) };

    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    let marked = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (performance.now() - marked > 400) {
        marked = performance.now();
        setStatus(`Downloading slides… ${Math.min(99, Math.round((received / total) * 100))}%`);
      }
    }
    const bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return { response, bytes };
  }

  async function load() {
    if (readOnly) {
      showFallback(
        `${format.toUpperCase()} files cannot be shown in the browser. Download it, or use the audio recording below.`,
        url,
      );
      return;
    }
    try {
      const pdfjs = await import(`${PDFJS_BASE}pdf.min.mjs`);
      pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}pdf.worker.min.mjs`;

      setStatus('Downloading slides…');
      let source = url;
      let downloadResult = await downloadSlides(source);
      // A signed Cloudinary link lasts a minute; a slow connection can outlive it.
      if ((downloadResult.response.status === 401 || downloadResult.response.status === 403) && refreshUrl) {
        setStatus('Refreshing the slide link…');
        source = await refreshUrl();
        downloadResult = await downloadSlides(source);
      }
      if (!downloadResult.response.ok || !downloadResult.bytes) {
        throw new Error(`The slides could not be downloaded (HTTP ${downloadResult.response.status}).`);
      }
      const bytes = downloadResult.bytes;
      if (destroyed) return;

      setStatus('Preparing slides…');
      objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      download.href = objectUrl;
      download.hidden = false;

      pdf = await pdfjs.getDocument({ data: bytes, isEvalSupported: false }).promise;
      if (destroyed) return;
      pageCount = pdf.numPages;
      pageNumber = Math.min(pageCount, Math.max(1, Number(startPage) || 1));
      updatePager();
      await renderCurrent();
      root.focus({ preventScroll: true });
    } catch (error) {
      if (destroyed) return;
      console.error('Slides unavailable:', error);
      showFallback('The slides could not be shown here. Open them in a new tab instead.', objectUrl || url);
    }
  }

  updatePager();
  load();

  return {
    element: root,
    get page() { return pageNumber; },
    get pageCount() { return pageCount; },
    destroy() {
      destroyed = true;
      renderToken += 1;
      observer?.disconnect();
      document.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(resizeTimer);
      try { renderTask?.cancel(); } catch { /* already finished */ }
      pdf?.destroy();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      root.remove();
    },
  };
}
