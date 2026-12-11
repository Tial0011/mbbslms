import { requireRole } from '../../scripts/guard.js';
import { logout } from '../../services/auth-service.js';
import { createLoadingIndicator } from '../../components/loading-indicator/loading-indicator.js';
import {
  createLecture, deleteLecture, getAttendance, getEngagement, getMediaUrl,
  getOverview, getStudents, listLectures, setLecturePublication, updateLecture,
} from '../../services/lecturer-api.js';
import { MEDIA_RULES, uploadMedia, validateMediaFile } from '../../services/media-upload.js';

const app = document.querySelector('#app');
const state = {
  user: null,
  profile: null,
  view: 'overview',
  lectures: [],
  overview: null,
  students: [],
  viewContainers: {},
  overviewRefreshPromise: null,
  overviewRefreshFailed: false,
  lastOverviewRefreshAt: 0,
  activeLectureId: '',
  editorId: '',
  editorLecture: null,
  editorAssets: { audio: null, slides: null, video: null },
  uploads: {},
};

const labels = {
  overview: 'Overview',
  lectures: 'My Lectures',
  create: 'Create Lecture',
  attendance: 'Attendance',
  students: 'Students',
  settings: 'Settings',
  engagement: 'Engagement report',
};

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

function svgIcon(name) {
  const paths = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    lectures: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 5.5v13A2.5 2.5 0 0 1 6.5 16H20M8 7h8M8 10h8"/>',
    create: '<path d="M12 5v14M5 12h14"/><circle cx="12" cy="12" r="9"/>',
    attendance: '<path d="M8 4h8M9 3h6v3H9z"/><rect x="5" y="4.5" width="14" height="17" rx="2"/><path d="m8 12 2 2 5-5M8 17h8"/>',
    students: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1zM16 5.2a3 3 0 0 1 0 5.6M18 14a5 5 0 0 1 3 4.6V20h-3"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.4.8l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.4-.8l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.7l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.4-.8l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.4.8l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.7z"/>',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const holder = document.createElement('span');
  holder.innerHTML = paths[name];
  svg.append(...holder.childNodes);
  return svg;
}

function buildShell() {
  app.innerHTML = `
    <div class="lecturer-layout">
      <button class="sidebar-scrim" type="button" aria-label="Close navigation" hidden></button>
      <aside class="lecturer-sidebar" aria-label="Lecturer navigation">
        <a class="brand" href="/pages/lecturer/dashboard.html" aria-label="PHS LMS home">
          <span class="brand__mark">P</span><span><strong>PHS LMS</strong><small>Lecturer workspace</small></span>
        </a>
        <div class="sidebar-course"><span class="sidebar-course__dot"></span><span><strong>Physiology</strong><small>200-level MBBS &amp; BDS</small></span></div>
        <nav class="sidebar-nav">
          <p class="sidebar-nav__label">WORKSPACE</p>
          <button type="button" data-view="overview"><span class="nav-icon"></span>Overview</button>
          <button type="button" data-view="lectures"><span class="nav-icon"></span>My Lectures</button>
          <button type="button" data-view="create"><span class="nav-icon"></span>Create Lecture</button>
          <button type="button" data-view="attendance"><span class="nav-icon"></span>Attendance</button>
          <button type="button" data-view="students"><span class="nav-icon"></span>Students</button>
          <button type="button" data-view="settings"><span class="nav-icon"></span>Settings</button>
        </nav>
        <div class="sidebar-bottom">
          <div class="sidebar-user"><span class="avatar" data-avatar></span><span class="sidebar-user__text"><strong data-name></strong><small>Lecturer</small></span></div>
          <button class="logout-button" type="button" data-logout><span aria-hidden="true">↪</span>Log out</button>
        </div>
      </aside>
      <div class="lecturer-main">
        <header class="topbar">
          <button class="mobile-menu" type="button" aria-label="Open navigation" aria-expanded="false">☰</button>
          <div class="topbar__titles"><p>Physiology course</p><h1 data-page-title>Overview</h1></div>
          <div class="topbar__profile"><span class="topbar__status-dot"></span><span data-top-name></span></div>
        </header>
        <main class="page-content" id="view-content" tabindex="-1">
          <div class="loader" role="status">Loading your lecturer workspace…</div>
        </main>
      </div>
      <div class="toast" role="status" aria-live="polite" hidden></div>
      <dialog class="content-dialog content-dialog--preview" id="preview-dialog" aria-labelledby="preview-title">
        <div class="dialog__header"><div><p class="eyebrow">LECTURE PREVIEW</p><h2 id="preview-title">Lecture preview</h2></div><button class="icon-button" type="button" data-close-preview aria-label="Close preview">×</button></div>
        <div class="dialog__body" data-preview-body></div>
        <div class="dialog__footer" data-preview-footer></div>
      </dialog>
      <dialog class="content-dialog content-dialog--small" id="student-dialog" aria-labelledby="student-dialog-title">
        <div class="dialog__header"><div><p class="eyebrow">ENGAGEMENT DETAIL</p><h2 id="student-dialog-title">Student progress</h2></div><button class="icon-button" type="button" data-close-student aria-label="Close details">×</button></div>
        <div class="dialog__body" data-student-body></div>
      </dialog>
    </div>`;

  for (const button of app.querySelectorAll('[data-view]')) {
    button.querySelector('.nav-icon').append(svgIcon(button.dataset.view === 'create' ? 'create' : button.dataset.view));
  }
  app.querySelector('[data-name]').textContent = state.profile.fullName;
  app.querySelector('[data-top-name]').textContent = state.profile.fullName;
  app.querySelector('[data-avatar]').textContent = initials(state.profile.fullName);
  app.querySelector('[data-logout]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await logout();
    } catch (error) {
      button.disabled = false;
      showToast(error.message || 'Could not log out. Please try again.', 'error');
    }
  });
  app.querySelector('.mobile-menu').addEventListener('click', toggleSidebar);
  app.querySelector('.sidebar-scrim').addEventListener('click', closeSidebar);
  app.querySelector('[data-close-preview]').addEventListener('click', () => app.querySelector('#preview-dialog').close());
  app.querySelector('[data-close-student]').addEventListener('click', () => app.querySelector('#student-dialog').close());
  app.addEventListener('click', (event) => {
    const nav = event.target.closest('[data-view]');
    if (nav) navigate(nav.dataset.view);
  });
  app.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSidebar();
  });
}

function initials(name) {
  return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

function toggleSidebar() {
  const open = !app.querySelector('.lecturer-sidebar').classList.contains('is-open');
  app.querySelector('.lecturer-sidebar').classList.toggle('is-open', open);
  app.querySelector('.sidebar-scrim').hidden = !open;
  app.querySelector('.mobile-menu').setAttribute('aria-expanded', String(open));
}

function closeSidebar() {
  app.querySelector('.lecturer-sidebar')?.classList.remove('is-open');
  const scrim = app.querySelector('.sidebar-scrim');
  if (scrim) scrim.hidden = true;
  app.querySelector('.mobile-menu')?.setAttribute('aria-expanded', 'false');
}

function showToast(message, type = 'success') {
  const toast = app.querySelector('.toast');
  toast.textContent = message;
  toast.className = `toast toast--${type}`;
  toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { toast.hidden = true; }, 5000);
}

function makeButton(text, action, className = 'button button--secondary') {
  const button = el('button', className, text);
  button.type = 'button';
  if (action) button.addEventListener('click', action);
  return button;
}

function statusBadge(status) {
  const badge = el('span', `status status--${status}`, status[0].toUpperCase() + status.slice(1));
  return badge;
}

function formatDate(value, options = {}) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: options.dateStyle || 'medium',
    ...(options.time ? { timeStyle: 'short' } : {}),
  }).format(date);
}

function attendanceWindowLabel(lecture, now = Date.now()) {
  if (lecture.status !== 'published') return 'Attendance pending publication';
  if (!lecture.availableFrom || !lecture.availableUntil) return 'Attendance window';
  const start = new Date(lecture.availableFrom).getTime();
  const end = new Date(lecture.availableUntil).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'Attendance window';
  if (now < start) return 'Attendance not live yet';
  if (now >= end) return 'Attendance closed';
  return 'Live attendance';
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function updateSelectedNavigation() {
  for (const button of app.querySelectorAll('[data-view]')) {
    const selected = button.dataset.view === state.view
      || (state.view === 'engagement' && button.dataset.view === 'lectures');
    button.classList.toggle('is-active', selected);
    if (selected) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  app.querySelector('[data-page-title]').textContent = labels[state.view] || 'Lecturer dashboard';
  closeSidebar();
}

async function navigate(view, { refresh = false } = {}) {
  state.view = view;
  if (view === 'create') {
    state.editorId = '';
    state.editorLecture = null;
    state.editorAssets = { audio: null, slides: null, video: null };
    state.uploads = {};
    delete state.viewContainers.create;
  }
  updateSelectedNavigation();
  const content = app.querySelector('#view-content');
  const key = view === 'engagement' ? `engagement:${state.activeLectureId}` : view;
  if (refresh) delete state.viewContainers[key];
  if (state.viewContainers[key]) {
    content.replaceChildren(state.viewContainers[key]);
    if (view === 'overview') void refreshOverview();
    return;
  }

  const container = el('div', 'view-container');
  state.viewContainers[key] = container;
  content.replaceChildren(container);
  if (['overview', 'lectures', 'students', 'engagement'].includes(view)) {
    container.append(createLoadingIndicator(
      view === 'engagement' ? 'Loading engagement report…' : `Loading ${labels[view].toLowerCase()}…`,
    ));
  }
  try {
    if (view === 'overview') {
      const result = await getOverview();
      state.overview = result.overview;
      state.lectures = result.lectures || [];
      state.lastOverviewRefreshAt = Date.now();
      state.overviewRefreshFailed = false;
      renderOverview(container);
    } else if (view === 'lectures') {
      state.lectures = (await listLectures()).lectures;
      renderLectures(container);
    } else if (view === 'create') {
      renderEditor(container, null);
    } else if (view === 'attendance') {
      if (!state.lectures.length) state.lectures = (await listLectures()).lectures;
      renderAttendance(container);
    } else if (view === 'students') {
      state.students = (await getStudents()).students;
      renderStudents(container);
    } else if (view === 'engagement') {
      if (!state.activeLectureId) throw new Error('Choose a lecture to view its engagement report.');
      const report = await getEngagement(state.activeLectureId);
      renderEngagement(container, report);
    } else {
      renderSettings(container);
    }
  } catch (error) {
    renderError(container, error.message || 'This section could not be loaded.', () => navigate(view, { refresh: true }));
  }
}

async function refreshOverview({ force = false } = {}) {
  if (!state.overview || state.overviewRefreshPromise) return state.overviewRefreshPromise;
  const now = Date.now();
  if (!force && now - state.lastOverviewRefreshAt < 15 * 60 * 1000) return;
  state.lastOverviewRefreshAt = now;
  state.overviewRefreshPromise = (async () => {
    try {
      const result = await getOverview();
      state.overview = result.overview;
      state.lectures = result.lectures || [];
      state.overviewRefreshFailed = false;
      const container = state.viewContainers.overview;
      if (container) renderOverview(container);
    } catch (error) {
      if (!state.overviewRefreshFailed) {
        state.overviewRefreshFailed = true;
        showToast(error.message || 'Dashboard counts could not be refreshed.', 'error');
      }
    } finally {
      state.overviewRefreshPromise = null;
    }
  })();
  return state.overviewRefreshPromise;
}

function invalidateLectureViews() {
  delete state.viewContainers.lectures;
  delete state.viewContainers.attendance;
  for (const key of Object.keys(state.viewContainers)) {
    if (key.startsWith('engagement:')) delete state.viewContainers[key];
  }
}

function renderError(parent, message, retry) {
  const panel = el('section', 'empty-state empty-state--error');
  panel.append(el('span', 'empty-state__mark', '!'), el('h2', '', 'Something went wrong'), el('p', '', message));
  panel.append(makeButton('Try again', retry, 'button button--primary'));
  parent.replaceChildren(panel);
}

function sectionHeader(title, description, actions = []) {
  const header = el('div', 'section-heading');
  const copy = el('div');
  copy.append(el('h2', '', title), el('p', '', description));
  header.append(copy);
  if (actions.length) {
    const group = el('div', 'section-heading__actions');
    group.append(...actions);
    header.append(group);
  }
  return header;
}

function metricCard(label, value, note, icon) {
  const card = el('article', 'metric-card');
  const top = el('div', 'metric-card__top');
  top.append(el('span', 'metric-card__label', label), el('span', 'metric-card__icon', icon));
  card.append(top, el('strong', 'metric-card__value', String(value)), el('span', 'metric-card__note', note));
  return card;
}

function renderOverview(parent) {
  const data = state.overview || {};
  const section = el('section', 'page-stack');
  const welcome = el('div', 'welcome-panel');
  const welcomeCopy = el('div');
  welcomeCopy.append(el('p', 'eyebrow', 'LECTURER DASHBOARD'), el('h2', '', `Welcome back, ${state.profile.fullName.split(' ')[0]}`), el('p', '', 'Manage your PHS lectures, students and attendance from one place.'));
  welcome.append(welcomeCopy, makeButton('Create a lecture', () => navigate('create'), 'button button--light'));
  const metrics = el('div', 'metrics-grid');
  metrics.append(
    metricCard('Registered students', data.totalStudents || 0, 'Across both departments', 'ST'),
    metricCard('MBBS students', data.mbbsStudents || 0, 'Registered learners', 'M'),
    metricCard('BDS students', data.bdsStudents || 0, 'Registered learners', 'B'),
    metricCard('Total lectures', data.totalLectures || 0, 'Created for PHS', 'L'),
    metricCard('Published lectures', data.publishedLectures || 0, 'Available now', 'P'),
    metricCard('Draft lectures', data.draftLectures || 0, 'Not yet published', 'D'),
  );
  const activityCard = el('section', 'panel activity-panel');
  activityCard.append(sectionHeader('Recent activity', 'The latest student and lecture updates.', [
    makeButton('Refresh overview', () => void refreshOverview({ force: true }), 'button button--secondary'),
  ]));
  const activity = el('div', 'activity-list');
  const items = data.recentActivity || [];
  if (!items.length) activity.append(el('p', 'empty-inline', 'Activity will appear here as students register and lectures are managed.'));
  for (const item of items) {
    const row = el('div', 'activity-item');
    const mark = el('span', `activity-item__mark activity-item__mark--${item.type}`, item.type === 'attendance' ? '✓' : item.type === 'student' ? 'S' : 'L');
    const copy = el('div', 'activity-item__copy');
    copy.append(el('strong', '', item.label), el('span', '', item.detail || ''));
    row.append(mark, copy, el('time', 'activity-item__time', formatDate(item.date, { time: true })));
    activity.append(row);
  }
  activityCard.append(activity);
  section.append(welcome, metrics, activityCard);
  parent.replaceChildren(section);
}

function renderLectures(parent) {
  const section = el('section', 'page-stack');
  section.append(sectionHeader('My lectures', 'Create and manage the lectures in your PHS course.', [
    makeButton('Create lecture', () => navigate('create'), 'button button--primary'),
  ]));
  if (!state.lectures.length) {
    const empty = el('div', 'empty-state');
    empty.append(el('span', 'empty-state__mark', '+'), el('h2', '', 'No lectures yet'), el('p', '', 'Create your first PHS lecture to start building the course.'), makeButton('Create lecture', () => navigate('create'), 'button button--primary'));
    section.append(empty);
    parent.replaceChildren(section);
    return;
  }

  const workflow = lectureWorkflow(-1);
  const list = el('div', 'lecture-list');
  for (const lecture of state.lectures) {
    const needsPreview = lecture.status === 'draft' || lecture.status === 'closed';
    const card = el('article', 'lecture-card');
    const heading = el('div', 'lecture-card__heading');
    const copy = el('div', 'lecture-card__title');
    copy.append(el('p', 'lecture-card__eyebrow', 'PHS LECTURE'), el('h3', '', lecture.title), el('p', '', lecture.topic || 'No topic added'));
    heading.append(copy, statusBadge(lecture.status));

    const attendanceWindow = el('div', 'lecture-card__availability');
    const attendanceLabel = attendanceWindowLabel(lecture);
    attendanceWindow.append(
      el('span', `lecture-card__section-label${attendanceLabel === 'Live attendance' ? ' lecture-card__section-label--live' : ''}`, attendanceLabel),
      el('span', '', `Opens ${formatDate(lecture.availableFrom, { time: true })}`),
      el('span', '', `Closes ${formatDate(lecture.availableUntil, { time: true })}`),
    );

    const stats = el('div', 'lecture-card__stats');
    for (const [label, value] of [
      ['Started', lecture.startedCount || 0],
      ['Marked attendance', lecture.attendanceCount || 0],
      ['Not started', lecture.notStartedCount || 0],
    ]) {
      const stat = el('div', 'lecture-stat');
      stat.append(el('strong', '', String(value)), el('span', '', label));
      stats.append(stat);
    }

    const actions = el('div', 'lecture-card__actions');
    const primaryActions = el('div', 'lecture-card__primary-actions');
    primaryActions.append(
      makeButton(needsPreview ? 'Preview & publish' : 'Preview', () => previewLecture(lecture), needsPreview ? 'button button--primary' : 'button button--secondary'),
      makeButton('Edit details', () => editLecture(lecture), 'button button--secondary'),
      makeButton('Engagement report', () => { state.activeLectureId = lecture.id; navigate('engagement'); }, 'button button--secondary'),
    );
    actions.append(primaryActions);
    if (!needsPreview) actions.append(makeButton('Unpublish', () => changePublication(lecture), 'button button--secondary'));
    actions.append(makeButton('Delete', () => removeLecture(lecture), 'button button--danger-quiet'));
    if (needsPreview) {
      actions.append(el('p', 'lecture-card__hint', 'Review the draft first. Once published, students can access the materials anytime; attendance is limited to the period above.'));
    }
    card.append(heading, attendanceWindow, stats, actions);
    list.append(card);
  }
  section.append(workflow, list);
  parent.replaceChildren(section);
}

function lectureWorkflow(activeStep) {
  const steps = [
    ['Create', 'Add details and materials'],
    ['Preview', 'Review the saved draft'],
    ['Publish', 'Keep materials accessible'],
  ];
  const list = el('ol', 'lecture-workflow');
  list.setAttribute('aria-label', 'Lecture publishing steps');
  for (const [index, [title, detail]] of steps.entries()) {
    const item = el('li', `lecture-workflow__step${index === activeStep ? ' is-current' : index < activeStep ? ' is-complete' : ''}`);
    const marker = el('span', 'lecture-workflow__marker', index < activeStep ? '✓' : String(index + 1));
    const copy = el('span', 'lecture-workflow__copy');
    copy.append(el('strong', '', title), el('small', '', detail));
    item.append(marker, copy);
    list.append(item);
  }
  return list;
}

function editLecture(lecture) {
  state.editorId = lecture.id;
  state.editorLecture = lecture;
  state.editorAssets = { audio: lecture.audio, slides: lecture.slides, video: lecture.video };
  state.uploads = {};
  state.view = 'create';
  updateSelectedNavigation();
  const container = el('div', 'view-container');
  state.viewContainers.create = container;
  app.querySelector('#view-content').replaceChildren(container);
  renderEditor(container, lecture);
  app.querySelector('[data-page-title]').textContent = 'Edit Lecture';
}

function makeField(labelText, input, hint = '') {
  const label = el('label', 'form-field');
  label.append(el('span', 'form-field__label', labelText), input);
  if (hint) label.append(el('small', 'form-field__hint', hint));
  return label;
}

function makeInput(type, name, placeholder = '') {
  const input = el('input', 'form-control');
  input.type = type;
  input.name = name;
  input.id = `lecture-${name}`;
  if (placeholder) input.placeholder = placeholder;
  return input;
}

function makeTextarea(name, placeholder = '') {
  const input = el('textarea', 'form-control');
  input.name = name;
  input.id = `lecture-${name}`;
  input.rows = 4;
  if (placeholder) input.placeholder = placeholder;
  return input;
}

function localDateInput(value, fallbackHours = 0) {
  const date = value ? new Date(value) : new Date();
  if (!value) date.setHours(date.getHours() + fallbackHours);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function matchingAttendanceDuration(startValue, endValue) {
  const hours = (new Date(endValue).getTime() - new Date(startValue).getTime()) / (60 * 60 * 1000);
  const preset = [1, 2, 3, 4, 6, 12, 24].find((value) => Math.abs(hours - value) < 1 / 60);
  return preset ? String(preset) : 'custom';
}

function renderEditor(parent, lecture) {
  const section = el('section', 'page-stack');
  section.append(sectionHeader(lecture ? 'Edit lecture' : 'Create a lecture', 'Add lecture details, learning materials and attendance settings.'));
  section.append(lectureWorkflow(0));
  const notice = el('div', 'inline-notice', 'Your lecture stays a draft until you publish it. Once published, students can access its materials anytime; attendance is available only during the scheduled window.');
  const form = el('form', 'panel lecture-form');
  form.noValidate = false;
  const info = el('div', 'form-section');
  info.append(el('h3', '', 'Lecture information'), el('p', 'form-section__intro', 'Give students a clear title and a short description.'));
  const title = makeInput('text', 'title', 'e.g. Introduction to cardiovascular physiology');
  title.value = lecture?.title || '';
  title.required = true;
  title.maxLength = 120;
  const topic = makeInput('text', 'topic', 'e.g. Cardiac cycle');
  topic.value = lecture?.topic || '';
  topic.required = true;
  topic.maxLength = 120;
  const description = makeTextarea('description', 'What will students learn in this lecture?');
  description.value = lecture?.description || '';
  description.required = true;
  description.maxLength = 2000;
  info.append(makeField('Lecture title', title), makeField('Topic', topic), makeField('Short description', description, 'Up to 2,000 characters.'));

  const materials = el('div', 'form-section');
  materials.append(el('h3', '', 'Learning materials'), el('p', 'form-section__intro', 'Select a file to upload it. If an upload fails, retry it without selecting the file again.'));
  const uploadGrid = el('div', 'upload-grid');
  for (const kind of ['audio', 'slides', 'video']) uploadGrid.append(createUploadCard(kind, state.editorAssets[kind]));
  materials.append(uploadGrid);

  const attendanceSettings = el('div', 'form-section');
  attendanceSettings.append(el('h3', '', 'Attendance'), el('p', 'form-section__intro', 'Published lecture materials remain available to students. Set how long attendance stays open.'));
  const dateGrid = el('div', 'form-grid attendance-grid');
  const start = makeInput('datetime-local', 'availableFrom');
  const end = makeInput('datetime-local', 'availableUntil');
  start.required = true;
  end.required = true;
  start.value = localDateInput(lecture?.availableFrom, 0);
  end.value = localDateInput(lecture?.availableUntil, lecture ? 0 : 2);
  const duration = el('select', 'form-control');
  duration.name = 'attendanceDurationHours';
  duration.id = 'lecture-attendanceDurationHours';
  for (const [value, label] of [
    ['1', '1 hour'],
    ['2', '2 hours'],
    ['3', '3 hours'],
    ['4', '4 hours'],
    ['6', '6 hours'],
    ['12', '12 hours'],
    ['24', '24 hours'],
    ['custom', 'Custom'],
  ]) duration.append(new Option(label, value));
  duration.value = lecture
    ? matchingAttendanceDuration(start.value, end.value)
    : '2';
  const updateAttendanceEnd = () => {
    const hours = Number(duration.value);
    const startDate = new Date(start.value);
    if (!Number.isFinite(hours) || Number.isNaN(startDate.getTime())) return;
    end.value = localDateInput(new Date(startDate.getTime() + hours * 60 * 60 * 1000).toISOString());
  };
  duration.addEventListener('change', updateAttendanceEnd);
  start.addEventListener('change', () => {
    if (duration.value !== 'custom') updateAttendanceEnd();
  });
  end.addEventListener('change', () => {
    duration.value = matchingAttendanceDuration(start.value, end.value);
  });
  dateGrid.append(
    makeField('Attendance opens', start),
    makeField('Duration', duration),
    makeField('Attendance closes', end),
  );
  const threshold = makeInput('number', 'minEngagementPercent');
  threshold.min = '1';
  threshold.max = '100';
  threshold.step = '1';
  threshold.required = true;
  threshold.value = String(lecture?.minEngagementPercent ?? 75);
  attendanceSettings.append(dateGrid, makeField('Minimum engagement for attendance (%)', threshold, 'Default is 75%. Students must reach this unique-audio percentage before marking attendance.'));

  const footer = el('div', 'form-actions');
  const cancel = makeButton('Cancel', () => navigate('lectures'), 'button button--secondary');
  const preview = makeButton(lecture ? 'Save changes & preview' : 'Save draft & preview', async () => {
    if (!form.reportValidity()) return;
    try {
      const saved = await saveEditor(form);
      if (saved.cleanupWarning) showToast('Lecture saved, but one or more replaced media files need cleanup.', 'error');
      else showToast('Draft saved. Review it before publishing.');
      await previewLecture(saved.lecture);
    } catch (error) {
      showToast(error.message, 'error');
    }
  }, 'button button--primary');
  const save = el('button', 'button button--secondary', lecture ? 'Save changes' : 'Save draft');
  save.type = 'submit';
  footer.append(cancel, save, preview);
  form.append(info, materials, attendanceSettings, footer);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    try {
      const saved = await saveEditor(form);
      showToast(
        saved.cleanupWarning
          ? 'Lecture saved, but one or more replaced media files need cleanup.'
          : lecture ? 'Lecture changes saved.' : 'Draft saved successfully.',
        saved.cleanupWarning ? 'error' : 'success',
      );
    } catch (error) {
      showToast(error.message, 'error');
    }
  });
  section.append(notice, form);
  parent.replaceChildren(section);
}

function createUploadCard(kind, existing) {
  const card = el('section', `upload-card upload-card--${kind}`);
  const required = kind !== 'video';
  const title = kind === 'audio' ? 'Audio recording' : kind === 'slides' ? 'Presentation slides' : 'Lecture video';
  const description = kind === 'audio' ? 'MP3, M4A, WAV, OGG, AAC or OPUS' : kind === 'slides' ? 'PDF, PPT or PPTX' : 'Optional: MP4, MOV, M4V or WebM';
  const heading = el('div', 'upload-card__heading');
  heading.append(el('span', 'upload-card__symbol', kind === 'audio' ? 'A' : kind === 'slides' ? 'S' : 'V'));
  const label = el('div');
  label.append(el('strong', '', title), el('span', '', `${required ? 'Required' : 'Optional'} · Max ${MEDIA_RULES[kind].maxLabel}`));
  heading.append(label);
  const input = makeInput('file', `${kind}File`);
  input.accept = MEDIA_RULES[kind].accept;
  input.setAttribute('aria-label', `${title}${required ? ', required' : ', optional'}`);
  const status = el('p', 'upload-status', existing ? `${existing.originalFilename || existing.format} · ${formatBytes(existing.bytes)}` : 'No file selected');
  status.dataset.uploadStatus = kind;
  const progress = el('progress', 'upload-progress');
  progress.max = 100;
  progress.value = 0;
  progress.hidden = true;
  const retry = makeButton('Retry upload', () => startUpload(kind, input.files?.[0], status, progress), 'button button--small button--secondary');
  retry.hidden = true;
  const fileLabel = el('label', 'button button--small button--secondary upload-card__choose', 'Choose file');
  fileLabel.append(input);
  const meta = el('div', 'upload-card__meta');
  meta.append(status, progress);
  card.append(heading, el('p', 'upload-card__description', description), fileLabel, meta, retry);
  input.addEventListener('change', () => {
    retry.hidden = true;
    startUpload(kind, input.files?.[0], status, progress);
  });
  if (existing) status.classList.add('upload-status--ready');
  return card;
}

async function startUpload(kind, file, status, progress) {
  if (!file) return;
  try {
    validateMediaFile(kind, file);
  } catch (error) {
    status.textContent = error.message;
    status.classList.add('upload-status--error');
    const retry = status.closest('.upload-card').querySelector('.upload-card__meta + button');
    retry.hidden = false;
    return;
  }
  const retry = status.closest('.upload-card').querySelector('.upload-card__meta + button');
  retry.hidden = true;
  status.classList.remove('upload-status--error', 'upload-status--ready');
  status.textContent = 'Preparing secure upload…';
  progress.hidden = false;
  progress.value = 0;
  const promise = uploadMedia(kind, file, (percent) => {
    progress.value = percent;
    status.textContent = `Uploading… ${percent}%`;
  });
  state.uploads[kind] = promise;
  try {
    state.editorAssets[kind] = await promise;
    status.textContent = `${file.name} · ${formatBytes(file.size)} · Uploaded`;
    status.classList.add('upload-status--ready');
  } catch (error) {
    state.editorAssets[kind] = state.editorLecture?.[kind] || null;
    status.textContent = error.message;
    status.classList.add('upload-status--error');
    retry.hidden = false;
  } finally {
    delete state.uploads[kind];
    progress.hidden = true;
  }
}

async function saveEditor(form) {
  if (Object.keys(state.uploads).length) throw new Error('Wait for all uploads to finish before saving.');
  const data = new FormData(form);
  const availableFrom = new Date(data.get('availableFrom'));
  const availableUntil = new Date(data.get('availableUntil'));
  if (Number.isNaN(availableFrom.getTime()) || Number.isNaN(availableUntil.getTime())) {
    throw new Error('Enter both attendance dates.');
  }
  if (availableUntil <= availableFrom) throw new Error('Attendance must close after it opens.');
  if (!state.editorAssets.audio || !state.editorAssets.slides) {
    throw new Error('Upload the required audio recording and presentation slides before saving.');
  }
  const lecture = {
    title: data.get('title'),
    topic: data.get('topic'),
    description: data.get('description'),
    availableFrom: availableFrom.toISOString(),
    availableUntil: availableUntil.toISOString(),
    minEngagementPercent: Number(data.get('minEngagementPercent')),
    audio: state.editorAssets.audio,
    slides: state.editorAssets.slides,
    video: state.editorAssets.video,
  };
  const result = state.editorId
    ? await updateLecture(state.editorId, lecture)
    : await createLecture(lecture);
  state.editorId = result.lecture.id;
  state.editorLecture = result.lecture;
  state.lectures = (await listLectures()).lectures;
  invalidateLectureViews();
  delete state.viewContainers.overview;
  void refreshOverview({ force: true });
  return result;
}

async function previewLecture(lecture) {
  if (!lecture?.id) {
    showToast('Save the lecture as a draft before previewing it.', 'error');
    return;
  }
  const canPublish = lecture.status === 'draft' || lecture.status === 'closed';
  const dialog = app.querySelector('#preview-dialog');
  const body = app.querySelector('[data-preview-body]');
  const footer = app.querySelector('[data-preview-footer]');
  body.replaceChildren(createLoadingIndicator('Preparing private preview links…'));
  footer.replaceChildren();
  app.querySelector('#preview-title').textContent = lecture.title;
  dialog.showModal();
  try {
    const media = {};
    for (const kind of ['audio', 'slides', 'video']) {
      if (lecture[kind]) media[kind] = (await getMediaUrl(lecture.id, kind)).url;
    }
    const content = el('div', 'preview-content');
    if (canPublish) content.append(lectureWorkflow(1));
    const summary = el('div', 'preview-summary');
    summary.append(el('p', 'eyebrow', lecture.topic), el('p', 'preview-description', lecture.description));
    const workspace = el('div', 'preview-workspace');
    const primary = el('section', 'preview-workspace__primary');
    primary.append(createSlidesPreview(lecture, media.slides));
    const support = el('aside', 'preview-workspace__support');
    support.append(createAudioPreview(lecture, media.audio));
    if (lecture.video && media.video) {
      const video = el('section', 'preview-material');
      video.append(el('h3', '', 'Optional lecture video'));
      const player = el('video', 'media-player');
      player.controls = true;
      player.preload = 'metadata';
      player.src = media.video;
      video.append(player);
      support.append(video);
    }
    const attendance = el('div', 'preview-availability');
    attendance.append(
      el('strong', '', attendanceWindowLabel(lecture)),
      el('span', '', `Attendance: ${formatDate(lecture.availableFrom, { time: true })} – ${formatDate(lecture.availableUntil, { time: true })}`),
      el('span', '', `Minimum engagement to mark attendance: ${lecture.minEngagementPercent}%`),
      el('span', '', 'Published learning materials remain available outside this attendance window.'),
    );
    support.append(attendance);
    workspace.append(primary, support);
    content.append(summary, workspace);
    if (canPublish) {
      const nextStep = el('div', 'preview-next-step');
      nextStep.append(el('strong', '', 'Next: publish when ready'), el('span', '', 'Students can access the materials anytime after publishing. Attendance is limited to the window shown above.'));
      content.append(nextStep);
    }
    body.replaceChildren(content);
    footer.append(
      statusBadge(lecture.status),
      makeButton('Close preview', () => dialog.close(), 'button button--secondary'),
    );
    if (canPublish) {
      footer.append(makeButton('Publish Lecture', async (event) => {
        event.currentTarget.disabled = true;
        try {
          await setLecturePublication(lecture.id, 'publish');
          dialog.close();
          showToast('Lecture published. Students can access its materials anytime; attendance follows the scheduled window.');
          await refreshCurrentView(state.view === 'create' ? 'lectures' : state.view);
        } catch (error) {
          event.currentTarget.disabled = false;
          showToast(error.message, 'error');
        }
      }, 'button button--primary'));
    }
  } catch (error) {
    body.replaceChildren(el('p', 'inline-error', error.message || 'The preview could not be loaded.'));
    footer.append(makeButton('Close preview', () => dialog.close(), 'button button--secondary'));
  }
}

function createExternalLink(href, label, className = 'text-link') {
  const link = el('a', className, label);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function createAudioPreview(lecture, source) {
  const file = lecture.audio || {};
  const section = el('section', 'preview-material preview-material--audio');
  const heading = el('div', 'preview-material__heading');
  const title = el('div', 'preview-material__title');
  title.append(
    el('h3', '', 'Audio recording'),
    el('span', 'preview-material__subtitle', 'Listen to the recording before publishing.'),
  );
  const actions = el('div', 'preview-material__actions');
  actions.append(
    el('span', 'media-format-badge', String(file.format || 'audio').toUpperCase()),
    createExternalLink(source, 'Open recording', 'button button--small button--secondary'),
  );
  heading.append(title, actions);

  const player = el('div', 'audio-player');
  const fileRow = el('div', 'audio-player__file');
  fileRow.append(el('span', 'audio-player__icon', 'AUDIO'));
  const fileDetails = el('div', 'audio-player__file-details');
  fileDetails.append(
    el('strong', '', file.originalFilename || `Lecture recording.${file.format || 'audio'}`),
    el('span', '', [String(file.format || 'Audio').toUpperCase(), formatBytes(file.bytes)].filter(Boolean).join(' · ')),
  );
  fileRow.append(fileDetails);

  const media = el('audio', 'audio-player__element');
  media.hidden = true;
  media.preload = 'metadata';
  media.src = source;
  media.setAttribute('aria-label', 'Lecture audio recording');

  const controls = el('div', 'audio-player__controls');
  const play = makeButton('▶', null, 'audio-player__play');
  play.setAttribute('aria-label', 'Play audio');
  const currentTime = el('span', 'audio-player__time', '0:00');
  const duration = el('span', 'audio-player__time', '--:--');
  const seek = el('input', 'audio-player__seek');
  seek.type = 'range';
  seek.min = '0';
  seek.max = '1000';
  seek.value = '0';
  seek.disabled = true;
  seek.setAttribute('aria-label', 'Audio position');
  const speed = makeButton('1×', null, 'audio-player__speed');
  speed.setAttribute('aria-label', 'Playback speed 1x');
  const timeline = el('div', 'audio-player__timeline');
  timeline.append(currentTime, seek, duration);
  controls.append(play, timeline, speed);

  const message = el('p', 'audio-player__message', 'Ready to play');
  message.setAttribute('role', 'status');
  let playbackRateIndex = 0;
  const playbackRates = [1, 1.25, 1.5, 2];
  const updatePlayButton = () => {
    const playing = !media.paused;
    play.textContent = playing ? 'Ⅱ' : '▶';
    play.setAttribute('aria-label', playing ? 'Pause audio' : 'Play audio');
  };
  const updateTimeline = () => {
    const percent = media.duration ? (media.currentTime / media.duration) * 100 : 0;
    seek.value = String(Math.round(percent * 10));
    seek.style.setProperty('--seek-progress', `${percent}%`);
    currentTime.textContent = formatMediaTime(media.currentTime);
  };

  play.addEventListener('click', () => {
    if (media.paused) {
      media.play().catch(() => {
        message.textContent = 'Playback could not start. Try opening the recording separately.';
        message.classList.add('audio-player__message--error');
      });
    } else {
      media.pause();
    }
  });
  media.addEventListener('loadedmetadata', () => {
    duration.textContent = formatMediaTime(media.duration);
    seek.disabled = false;
    message.textContent = 'Ready to play';
  });
  media.addEventListener('timeupdate', updateTimeline);
  media.addEventListener('play', updatePlayButton);
  media.addEventListener('pause', updatePlayButton);
  media.addEventListener('ended', updatePlayButton);
  media.addEventListener('error', () => {
    message.textContent = 'The recording could not be loaded. Try opening it separately.';
    message.classList.add('audio-player__message--error');
    play.disabled = true;
  });
  seek.addEventListener('input', () => {
    if (media.duration) media.currentTime = (Number(seek.value) / 1000) * media.duration;
  });
  speed.addEventListener('click', () => {
    playbackRateIndex = (playbackRateIndex + 1) % playbackRates.length;
    media.playbackRate = playbackRates[playbackRateIndex];
    speed.textContent = `${media.playbackRate}×`;
    speed.setAttribute('aria-label', `Playback speed ${media.playbackRate}x`);
  });

  player.append(fileRow, controls, message);
  section.append(heading, player, media);
  return section;
}

function createSlidesPreview(lecture, source) {
  const file = lecture.slides || {};
  const format = String(file.format || '').toLowerCase();
  const section = el('section', 'preview-material preview-material--slides');
  const heading = el('div', 'preview-material__heading');
  const title = el('div', 'preview-material__title');
  title.append(
    el('h3', '', 'Presentation slides'),
    el('span', 'preview-material__subtitle', file.originalFilename || `${format.toUpperCase()} lecture slides`),
  );
  const actions = el('div', 'preview-material__actions');
  actions.append(
    el('span', 'media-format-badge', format.toUpperCase() || 'SLIDES'),
    createExternalLink(
      source,
      format === 'pdf' ? 'Open PDF in new tab' : `Download ${format.toUpperCase()} slides`,
      'button button--small button--secondary',
    ),
  );
  heading.append(title, actions);
  section.append(heading);

  if (format === 'pdf') {
    const viewer = el('div', 'slides-viewer');
    const toolbar = el('div', 'slides-viewer__toolbar');
    const pageControls = el('div', 'slides-viewer__page-controls');
    const previous = makeButton('‹', null, 'slides-viewer__control');
    previous.setAttribute('aria-label', 'Previous slide');
    previous.disabled = true;
    const pageLabel = el('span', 'slides-viewer__page', 'Loading slides…');
    const next = makeButton('›', null, 'slides-viewer__control');
    next.setAttribute('aria-label', 'Next slide');
    next.disabled = true;
    pageControls.append(previous, pageLabel, next);
    const zoomControls = el('div', 'slides-viewer__zoom-controls');
    const zoomOut = makeButton('−', null, 'slides-viewer__control');
    zoomOut.setAttribute('aria-label', 'Zoom out');
    zoomOut.disabled = true;
    const zoomLabel = el('span', 'slides-viewer__zoom', '100%');
    const zoomIn = makeButton('+', null, 'slides-viewer__control');
    zoomIn.setAttribute('aria-label', 'Zoom in');
    zoomIn.disabled = true;
    zoomControls.append(zoomOut, zoomLabel, zoomIn);
    toolbar.append(pageControls, zoomControls);
    const canvasWrap = el('div', 'slides-viewer__canvas-wrap');
    const canvas = el('canvas', 'slides-viewer__canvas');
    canvas.setAttribute('aria-label', 'Presentation slide');
    const status = el('p', 'slides-viewer__status', 'Preparing slide preview…');
    status.setAttribute('role', 'status');
    canvasWrap.append(canvas, status);
    viewer.append(toolbar, canvasWrap);
    void renderPdfSlides(source, { canvas, canvasWrap, status, pageLabel, previous, next, zoomOut, zoomIn, zoomLabel });
    section.append(viewer);
  } else {
    const fallback = el('div', 'slides-download-panel');
    const details = el('div', 'slides-download-panel__details');
    details.append(
      el('strong', '', 'Open the presentation to review it'),
      el('p', '', 'This file type cannot be previewed inside the browser. Download the slides to view them in your presentation app.'),
    );
    fallback.append(el('span', 'slides-download-panel__format', format.toUpperCase() || 'SLIDES'), details);
    section.append(fallback);
  }
  return section;
}

async function renderPdfSlides(source, viewer) {
  const { canvas, canvasWrap, status, pageLabel, previous, next, zoomOut, zoomIn, zoomLabel } = viewer;
  const showError = (error) => {
    console.error('PDF slide preview failed.', error);
    status.hidden = false;
    status.textContent = 'The PDF preview could not be rendered. Open the PDF in a new tab instead.';
    status.classList.add('slides-viewer__status--error');
    previous.disabled = true;
    next.disabled = true;
    zoomOut.disabled = true;
    zoomIn.disabled = true;
  };
  try {
    const { getDocument, GlobalWorkerOptions } = await import('/vendor/pdfjs/pdf.mjs');
    GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.mjs';
    const loadingTask = getDocument({ url: source, disableRange: true, disableStream: true });
    loadingTask.onProgress = ({ loaded, total }) => {
      if (total) status.textContent = `Loading slides… ${Math.min(100, Math.round((loaded / total) * 100))}%`;
    };
    const pdf = await loadingTask.promise;
    let pageNumber = 1;
    let zoom = 1;
    let renderTask;
    let isRendering = false;
    const renderPage = async () => {
      if (isRendering) return;
      isRendering = true;
      previous.disabled = true;
      next.disabled = true;
      zoomOut.disabled = true;
      zoomIn.disabled = true;
      try {
        const page = await pdf.getPage(pageNumber);
        const baseViewport = page.getViewport({ scale: 1 });
        const availableWidth = Math.max(280, canvasWrap.clientWidth - 40);
        const fitScale = availableWidth / baseViewport.width;
        const scale = fitScale * zoom;
        const viewport = page.getViewport({ scale });
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
        canvas.width = Math.floor(viewport.width * pixelRatio);
        canvas.height = Math.floor(viewport.height * pixelRatio);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        const context = canvas.getContext('2d');
        renderTask = page.render({
          canvasContext: context,
          viewport,
          transform: pixelRatio === 1 ? null : [pixelRatio, 0, 0, pixelRatio, 0, 0],
        });
        await renderTask.promise;
        pageLabel.textContent = `Page ${pageNumber} of ${pdf.numPages}`;
        zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
        status.hidden = true;
      } finally {
        isRendering = false;
        previous.disabled = pageNumber <= 1;
        next.disabled = pageNumber >= pdf.numPages;
        zoomOut.disabled = zoom <= 0.75;
        zoomIn.disabled = zoom >= 2;
      }
    };
    const changePage = async (delta) => {
      pageNumber = Math.min(pdf.numPages, Math.max(1, pageNumber + delta));
      status.hidden = false;
      status.textContent = 'Rendering slide…';
      await renderPage();
    };
    const runViewerAction = async (action) => {
      try {
        await action();
      } catch (error) {
        showError(error);
      }
    };
    previous.addEventListener('click', () => void runViewerAction(() => changePage(-1)));
    next.addEventListener('click', () => void runViewerAction(() => changePage(1)));
    zoomOut.addEventListener('click', () => void runViewerAction(async () => {
      zoom = Math.max(0.75, zoom - 0.25);
      await renderPage();
    }));
    zoomIn.addEventListener('click', () => void runViewerAction(async () => {
      zoom = Math.min(2, zoom + 0.25);
      await renderPage();
    }));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await renderPage();
  } catch (error) {
    showError(error);
  }
}

function formatMediaTime(value) {
  if (!Number.isFinite(value) || value < 0) return '--:--';
  const totalSeconds = Math.floor(value);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

async function changePublication(lecture) {
  const action = lecture.status === 'draft' || lecture.status === 'closed' ? 'publish' : 'unpublish';
  const message = action === 'publish'
    ? `Publish "${lecture.title}"? Students can access its materials anytime; attendance is limited to the configured period.`
    : `Unpublish "${lecture.title}"? Students will no longer be able to access it.`;
  if (!window.confirm(message)) return;
  try {
    await setLecturePublication(lecture.id, action);
    showToast(action === 'publish' ? 'Lecture published.' : 'Lecture unpublished.');
    await refreshCurrentView();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function removeLecture(lecture) {
  if (!window.confirm(`Delete "${lecture.title}" and its attendance/progress records? This cannot be undone.`)) return;
  try {
    await deleteLecture(lecture.id);
    showToast('Lecture and its private media files were deleted.');
    await refreshCurrentView();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function refreshCurrentView(view = state.view) {
  invalidateLectureViews();
  delete state.viewContainers.overview;
  await navigate(view, { refresh: true });
  if (view !== 'overview') void refreshOverview({ force: true });
}

function renderAttendance(parent) {
  const section = el('section', 'page-stack');
  section.append(sectionHeader('Attendance register', 'Choose a lecture to review submissions sorted by matric number, filter student records, or download a CSV report.'));
  if (!state.lectures.length) {
    section.append(emptyMessage('No lectures available', 'Create a lecture before attendance reports can be shown.'));
    parent.replaceChildren(section);
    return;
  }
  const controls = el('div', 'report-controls attendance-controls panel');
  const select = el('select', 'form-control');
  select.setAttribute('aria-label', 'Select a lecture');
  select.append(new Option('Select a lecture', ''));
  for (const lecture of state.lectures) select.append(new Option(lecture.title, lecture.id));
  const activeLectureExists = state.lectures.some((lecture) => lecture.id === state.activeLectureId);
  select.value = activeLectureExists ? state.activeLectureId : state.lectures[0].id;
  state.activeLectureId = select.value;
  const search = makeInput('search', 'attendanceSearch', 'Search by name or matric number');
  const department = el('select', 'form-control');
  department.setAttribute('aria-label', 'Filter by department');
  department.append(new Option('All departments', 'All'), new Option('MBBS', 'MBBS'), new Option('BDS', 'BDS'));
  controls.append(makeField('Lecture', select), makeField('Search', search), makeField('Department', department));
  const report = el('div', 'report-result');
  section.append(controls, report);
  parent.replaceChildren(section);

  let attendanceRows = [];
  const load = async () => {
    state.activeLectureId = select.value;
    report.replaceChildren(createLoadingIndicator('Loading attendance…'));
    if (!select.value) {
      report.replaceChildren(emptyMessage('Select a lecture', 'Choose a lecture to view its attendance report.'));
      return;
    }
    try {
      const result = await getAttendance(select.value);
      attendanceRows = result.attendance;
      const title = section.querySelector('.section-heading');
      if (title) title.dataset.lectureTitle = result.lecture.title;
      drawAttendance(report, result.lecture.title, attendanceRows, search.value, department.value);
    } catch (error) {
      renderError(report, error.message, load);
    }
  };
  select.addEventListener('change', load);
  search.addEventListener('input', () => drawAttendance(report, select.selectedOptions[0]?.textContent || '', attendanceRows, search.value, department.value));
  department.addEventListener('change', () => drawAttendance(report, select.selectedOptions[0]?.textContent || '', attendanceRows, search.value, department.value));
  load();
}

function drawAttendance(parent, lectureTitle, rows, term, department) {
  const normalized = term.trim().toLowerCase();
  const filtered = rows.filter((row) => (department === 'All' || row.department === department)
    && (!normalized || row.fullName.toLowerCase().includes(normalized) || row.matricNumber.toLowerCase().includes(normalized)));
  const panel = el('div', 'panel table-panel');
  const counts = el('div', 'summary-strip');
  counts.append(
    metricCard('Attendance marked', rows.length, lectureTitle, '✓'),
    metricCard('MBBS', rows.filter((row) => row.department === 'MBBS').length, 'Attendance submissions', 'M'),
    metricCard('BDS', rows.filter((row) => row.department === 'BDS').length, 'Attendance submissions', 'B'),
  );
  panel.append(counts);
  const toolbar = el('div', 'table-toolbar');
  toolbar.append(el('p', '', `${filtered.length} of ${rows.length} submissions`));
  const exportButton = makeButton('Export CSV', () => exportCsv(lectureTitle, filtered), 'button button--secondary');
  exportButton.disabled = !filtered.length;
  toolbar.append(exportButton);
  panel.append(toolbar);
  if (!filtered.length) {
    panel.append(rows.length
      ? emptyMessage('No matching submissions', 'Try changing your search or department filter.')
      : emptyMessage('No submissions yet', 'Confirmed records will appear here after students meet the engagement requirement and submit attendance.'));
    parent.replaceChildren(panel);
    return;
  }
  const table = el('table', 'data-table');
  const header = el('thead');
  const headerRow = el('tr');
  for (const label of ['Full name', 'Matric number', 'Department', 'Attendance time', 'Engagement']) {
    const heading = el('th', '', label);
    if (label === 'Matric number') heading.setAttribute('aria-sort', 'ascending');
    headerRow.append(heading);
  }
  header.append(headerRow);
  const body = el('tbody');
  for (const row of filtered) {
    const tr = el('tr');
    tr.append(el('td', '', row.fullName), el('td', '', row.matricNumber), el('td', '', row.department), el('td', '', formatDate(row.submittedAt, { time: true })), el('td', '', `${row.engagementPercent}%`));
    body.append(tr);
  }
  table.append(header, body);
  const scroll = el('div', 'table-scroll');
  scroll.append(table);
  panel.append(scroll);
  parent.replaceChildren(panel);
}

function exportCsv(lectureTitle, rows) {
  const quote = (value) => {
    let text = String(value ?? '');
    if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const lines = [
    ['Lecture', 'Full name', 'Matric number', 'Department', 'Attendance timestamp (ISO)', 'Engagement percent'].map(quote).join(','),
    ...rows.map((row) => [lectureTitle, row.fullName, row.matricNumber, row.department, row.submittedAt, row.engagementPercent].map(quote).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug(lectureTitle)}-attendance.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slug(value) {
  return String(value || 'lecture').normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'lecture';
}

function renderStudents(parent) {
  const section = el('section', 'page-stack');
  section.append(sectionHeader('Student directory', 'Read-only student profiles registered for the PHS course.'));
  const controls = el('div', 'report-controls panel');
  const search = makeInput('search', 'studentSearch', 'Search by name or matric number');
  const department = el('select', 'form-control');
  department.setAttribute('aria-label', 'Filter by department');
  department.append(new Option('All departments', 'All'), new Option('MBBS', 'MBBS'), new Option('BDS', 'BDS'));
  controls.append(makeField('Search students', search), makeField('Department', department));
  const result = el('div', 'panel table-panel');
  section.append(controls, result);
  parent.replaceChildren(section);
  const draw = () => {
    const term = search.value.trim().toLowerCase();
    const students = state.students.filter((student) => (department.value === 'All' || student.department === department.value)
      && (!term || student.fullName.toLowerCase().includes(term) || student.matricNumber.toLowerCase().includes(term)));
    result.replaceChildren();
    const toolbar = el('div', 'table-toolbar');
    toolbar.append(el('p', '', `${students.length} student${students.length === 1 ? '' : 's'}`));
    result.append(toolbar);
    if (!students.length) {
      result.append(emptyMessage(state.students.length ? 'No matching students' : 'No students registered yet', 'Students who complete registration will appear here.'));
      return;
    }
    const table = el('table', 'data-table');
    const header = el('thead');
    const tr = el('tr');
    for (const label of ['Full name', 'Matric number', 'Department', 'Email address', 'Registration date']) tr.append(el('th', '', label));
    header.append(tr);
    const body = el('tbody');
    for (const student of students) {
      const row = el('tr');
      row.append(el('td', '', student.fullName), el('td', '', student.matricNumber), el('td', '', student.department), el('td', '', student.email), el('td', '', formatDate(student.registeredAt)));
      body.append(row);
    }
    table.append(header, body);
    const scroll = el('div', 'table-scroll');
    scroll.append(table);
    result.append(scroll);
  };
  search.addEventListener('input', draw);
  department.addEventListener('change', draw);
  draw();
}

function renderEngagement(parent, report) {
  const section = el('section', 'page-stack');
  section.append(sectionHeader(report.lecture.title, `Student progress and attendance eligibility (${report.lecture.minEngagementPercent}% unique-audio requirement).`, [
    makeButton('Back to lectures', () => navigate('lectures'), 'button button--secondary'),
  ]));
  const summary = el('div', 'summary-strip');
  summary.append(
    metricCard('Started', report.summary.started, 'Students', 'S'),
    metricCard('Attendance eligible', report.summary.thresholdMet, 'Requirement reached', '✓'),
    metricCard('Marked attendance', report.summary.attendanceSubmitted, 'Confirmed records', 'A'),
  );
  const panel = el('div', 'panel table-panel');
  panel.append(summary);
  if (!report.students.length) {
    panel.append(emptyMessage('No students have started', 'Students will appear here after they begin listening to the lecture.'));
    section.append(panel);
    parent.replaceChildren(section);
    return;
  }
  const scroll = el('div', 'table-scroll');
  const table = el('table', 'data-table');
  const header = el('thead');
  const headRow = el('tr');
  for (const label of ['Student', 'Matric number', 'Department', 'Unique audio', 'Progress', 'Status', 'Details']) headRow.append(el('th', '', label));
  header.append(headRow);
  const body = el('tbody');
  for (const student of report.students) {
    const row = el('tr');
    const nameCell = el('td', 'lecture-cell');
    nameCell.append(el('strong', '', student.fullName), el('span', '', `Started ${formatDate(student.startedAt, { time: true })}`));
    const seconds = student.uniqueSeconds;
    const duration = student.durationSeconds;
    const progressText = duration ? `${Math.min(100, student.engagementPercent || Math.round(seconds / duration * 100))}%` : '—';
    row.append(
      nameCell,
      el('td', '', student.matricNumber),
      el('td', '', student.department),
      el('td', '', duration ? `${Math.floor(seconds / 60)} / ${Math.ceil(duration / 60)} min` : '—'),
      el('td', '', progressText),
      (() => {
        const cell = el('td');
        const label = ({ started: 'Started', threshold: 'Attendance eligible', attendance: 'Marked attendance' })[student.state];
        cell.append(el('span', `progress-status progress-status--${student.state}`, label));
        return cell;
      })(),
      makeButton('View progress', () => showStudentProgress(student), 'table-action'),
    );
    body.append(row);
  }
  table.append(header, body);
  scroll.append(table);
  panel.append(scroll);
  section.append(panel);
  parent.replaceChildren(section);
}

function showStudentProgress(student) {
  const body = app.querySelector('[data-student-body]');
  const dialog = app.querySelector('#student-dialog');
  app.querySelector('#student-dialog-title').textContent = student.fullName;
  const details = el('dl', 'student-detail-list');
  const fields = [
    ['Matric number', student.matricNumber],
    ['Department', student.department],
    ['Status', ({ started: 'Started', threshold: 'Attendance eligible', attendance: 'Marked attendance' })[student.state]],
    ['Unique audio portions', `${Math.floor(student.uniqueSeconds / 60)} minutes ${Math.round(student.uniqueSeconds % 60)} seconds`],
    ['Engagement', `${student.engagementPercent || 0}%`],
    ['Started at', formatDate(student.startedAt, { time: true })],
    ['Attendance eligible since', formatDate(student.thresholdMetAt, { time: true })],
    ['Attendance marked at', formatDate(student.attendanceAt, { time: true })],
  ];
  for (const [label, value] of fields) details.append(el('dt', '', label), el('dd', '', value));
  body.replaceChildren(details);
  dialog.showModal();
}

function renderSettings(parent) {
  const section = el('section', 'page-stack');
  section.append(sectionHeader('Workspace settings', 'Review the course defaults and account details for your lecturer workspace.'));
  const cards = el('div', 'settings-grid');
  const course = el('section', 'panel settings-card');
  const courseHeader = el('div', 'settings-card__header');
  const courseTitle = el('div', 'settings-card__heading');
  courseTitle.append(el('span', 'settings-card__eyebrow', 'COURSE'), el('h2', '', 'Course defaults'));
  courseHeader.append(el('span', 'settings-card__icon', 'P'), courseTitle, el('span', 'settings-card__tag', 'PHS'));
  course.append(courseHeader);
  const courseDetails = el('dl', 'settings-details');
  for (const [label, value] of [
    ['Course', 'Physiology'],
    ['Departments', 'MBBS and BDS'],
    ['Default attendance window', '2 hours'],
    ['Default engagement threshold', '75%'],
  ]) {
    courseDetails.append(el('dt', '', label), el('dd', '', value));
  }
  course.append(courseDetails, el('p', 'settings-card__note', 'These defaults apply to new lectures. You can adjust attendance times and the engagement threshold for each lecture. Published materials remain accessible after attendance closes.'));
  const account = el('section', 'panel settings-card');
  const accountHeader = el('div', 'settings-card__header');
  const accountTitle = el('div', 'settings-card__heading');
  accountTitle.append(el('span', 'settings-card__eyebrow', 'SIGNED-IN PROFILE'), el('h2', '', 'Lecturer account'));
  accountHeader.append(el('span', 'settings-card__icon', initials(state.profile.fullName)), accountTitle, el('span', 'settings-card__tag', 'LECTURER'));
  account.append(accountHeader);
  const accountDetails = el('dl', 'settings-details');
  for (const [label, value] of [['Name', state.profile.fullName], ['Email', state.user.email || '—'], ['Access level', 'Lecturer']]) {
    accountDetails.append(el('dt', '', label), el('dd', '', value));
  }
  account.append(accountDetails);
  cards.append(course, account);
  const note = el('div', 'inline-notice');
  note.append(el('strong', '', 'Engagement reporting is an estimate.'), el('p', '', 'Progress stores merged, unique audio intervals reported by the player. Browser playback data cannot prove that a student was attentive.'));
  section.append(cards, note);
  parent.replaceChildren(section);
}

function emptyMessage(title, message) {
  const empty = el('div', 'empty-state empty-state--compact');
  empty.append(el('h2', '', title), el('p', '', message));
  return empty;
}

const { user, profile } = await requireRole('lecturer');
state.user = user;
state.profile = profile;
buildShell();
await navigate('overview');
setInterval(() => {
  if (state.view === 'overview' && !document.hidden) void refreshOverview();
}, 15 * 60_000);
document.addEventListener('visibilitychange', () => {
  if (state.view === 'overview' && !document.hidden) void refreshOverview();
});
