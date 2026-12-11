import { mountNavbar } from '../../components/navbar/navbar.js';
import { createNotice } from '../../components/notice/notice.js';
import { requireRole } from '../../scripts/guard.js';
import { ROUTES } from '../../scripts/router.js';
import { logout } from '../../services/auth-service.js';
import { getStudentDashboard } from '../../services/student-api.js';

const app = document.querySelector('#app');
await requireRole('student');
await mountNavbar('#navbar', { onLogout: logout, variant: 'student' });

let data;
try {
  data = await getStudentDashboard();
} catch (error) {
  app.replaceChildren(await createNotice({
    title: 'Could not load your learning dashboard',
    message: error.message || 'Check your connection and try again.',
    actions: [{ label: 'Try again', onClick: () => window.location.reload() }],
  }));
  await new Promise(() => {});
}

const firstName = data.student.fullName.trim().split(/\s+/)[0] || 'Student';
const state = { view: 'dashboard', term: '' };
const STATUS = {
  not_started: 'Not started',
  in_progress: 'In progress',
  attendance_eligible: 'Attendance eligible',
  completed: 'Completed',
  attendance_recorded: 'Attendance recorded',
};

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function dateLabel(value, options = {}) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: options.dateStyle || 'medium',
    ...(options.time ? { timeStyle: 'short' } : {}),
  }).format(date);
}

function durationLabel(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return '0 min';
  const minutes = Math.round(value / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} hr ${remainder} min` : `${hours} hr`;
}

function lectureUrl(lectureId) {
  return `${ROUTES.studentLecture}?lectureId=${encodeURIComponent(lectureId)}`;
}

function studentNavIcon(view) {
  const paths = {
    dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    lectures: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 5.5v13A2.5 2.5 0 0 1 6.5 16H20M8 7h8M8 10h8"/>',
    progress: '<path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 5-6"/><path d="M16 7h3v3"/>',
    attendance: '<rect x="5" y="4.5" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM8 12l2 2 5-5M8 17h8"/>',
    profile: '<circle cx="12" cy="8" r="3.5"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  };
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '1.8');
  icon.setAttribute('stroke-linecap', 'round');
  icon.setAttribute('stroke-linejoin', 'round');
  icon.setAttribute('aria-hidden', 'true');
  const holder = document.createElement('span');
  holder.innerHTML = paths[view];
  icon.append(...holder.childNodes);
  return icon;
}

function navigate(view) {
  state.view = view;
  render();
  app.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function viewButton(view, label, active) {
  const button = el('button', `student-nav__item${active ? ' is-active' : ''}`);
  button.type = 'button';
  button.dataset.view = view;
  button.setAttribute('aria-current', active ? 'page' : 'false');
  button.append(studentNavIcon(view), el('span', 'student-nav__label', label));
  button.addEventListener('click', () => navigate(view));
  return button;
}

function createShell() {
  const shell = el('div', 'student-workspace');
  const welcome = el('section', 'student-welcome');
  const welcomeCopy = el('div', 'student-welcome__copy');
  welcomeCopy.append(
    el('p', 'student-eyebrow', 'YOUR PHS STUDENT SPACE'),
    el('h1', '', 'Physiology, in focus.'),
    el('p', '', `Your lecture slides, recordings, listening progress, and attendance for the ${data.student.department} programme.`),
  );
  const exploreLectures = el('button', 'student-welcome__action');
  exploreLectures.type = 'button';
  exploreLectures.append(el('span', '', 'Explore lectures'), el('span', 'student-welcome__action-arrow', '→'));
  exploreLectures.addEventListener('click', () => navigate('lectures'));
  welcomeCopy.append(exploreLectures);

  const coursePanel = el('div', 'student-welcome__course');
  const courseHeading = el('div', 'student-welcome__course-heading');
  courseHeading.append(
    el('span', 'student-welcome__course-label', 'COURSE'),
    el('span', 'student-welcome__course-code', data.course.code),
  );
  coursePanel.append(
    courseHeading,
    el('h2', 'student-welcome__course-title', data.course.title),
    el('div', 'student-welcome__course-divider'),
  );
  const studentChip = el('div', 'student-welcome__identity');
  const studentCopy = el('span', 'student-welcome__student-copy');
  studentChip.append(
    el('span', 'student-welcome__avatar', firstName.slice(0, 1).toUpperCase()),
    studentCopy,
  );
  studentCopy.append(
    el('strong', '', data.student.fullName),
    el('span', 'student-department', data.student.department),
  );
  coursePanel.append(studentChip);
  welcome.append(welcomeCopy, coursePanel);

  const nav = el('nav', 'student-nav');
  nav.setAttribute('aria-label', 'Student sections');
  for (const [view, label] of [
    ['dashboard', 'Dashboard'],
    ['lectures', 'My lectures'],
    ['progress', 'My progress'],
    ['attendance', 'My attendance'],
    ['profile', 'Profile'],
  ]) nav.append(viewButton(view, label, state.view === view));

  const content = el('main', 'student-content');
  content.id = 'student-content';
  content.tabIndex = -1;
  shell.append(nav, welcome, content);
  app.replaceChildren(shell);
  return content;
}

function sectionTitle(title, detail) {
  const heading = el('div', 'student-section-title');
  heading.append(el('h2', '', title), el('p', '', detail));
  return heading;
}

function metric(label, value, note, icon) {
  const card = el('article', 'student-metric');
  card.append(
    el('span', 'student-metric__icon', icon),
    el('span', 'student-metric__label', label),
    el('strong', 'student-metric__value', String(value)),
    el('span', 'student-metric__note', note),
  );
  return card;
}

function statusBadge(lecture) {
  return el('span', `student-status student-status--${lecture.progress.status}`, STATUS[lecture.progress.status] || 'Not started');
}

function progressLine(lecture) {
  const progress = el('div', 'student-progress');
  const top = el('div', 'student-progress__top');
  top.append(el('span', '', 'Unique listening'), el('strong', '', `${Math.round(lecture.progress.engagementPercent)}%`));
  const track = el('div', 'student-progress__track');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', `Unique listening progress for ${lecture.title}`);
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  track.setAttribute('aria-valuenow', String(Math.round(lecture.progress.engagementPercent)));
  const fill = el('span', 'student-progress__fill');
  fill.style.width = `${Math.max(0, Math.min(100, lecture.progress.engagementPercent))}%`;
  track.append(fill);
  progress.append(top, track);
  return progress;
}

function attendanceMessage(lecture) {
  if (lecture.attendance.recorded) {
    return `Attendance recorded ${dateLabel(lecture.attendance.submittedAt, { time: true })}`;
  }
  if (lecture.attendanceOpen) {
    const closes = `Attendance closes ${dateLabel(lecture.attendanceClosesAt, { time: true })}.`;
    return lecture.progress.status === 'attendance_eligible' || lecture.progress.status === 'completed'
      ? `${closes} You can mark attendance now.`
      : `${closes} Reach ${lecture.minEngagementPercent}% unique listening to unlock.`;
  }
  const opensAt = new Date(lecture.attendanceStartsAt);
  const closesAt = new Date(lecture.attendanceClosesAt);
  if (Number.isFinite(opensAt.getTime()) && opensAt.getTime() > Date.now()) {
    return `Attendance opens ${dateLabel(lecture.attendanceStartsAt, { time: true })}.`;
  }
  if (Number.isFinite(closesAt.getTime()) && closesAt.getTime() <= Date.now()) {
    return 'Attendance is closed; published materials remain available.';
  }
  return 'Attendance is not currently open.';
}

function lectureCard(lecture) {
  const card = el('article', 'student-lecture-card');
  const header = el('div', 'student-lecture-card__heading');
  const copy = el('div', 'student-lecture-card__copy');
  copy.append(el('p', 'student-eyebrow', lecture.topic), el('h3', '', lecture.title));
  header.append(copy, statusBadge(lecture));
  card.append(header);
  card.append(el('p', 'student-lecture-card__description', lecture.description));
  card.append(progressLine(lecture));
  const meta = el('div', 'student-lecture-card__meta');
  meta.append(
    el('span', '', `Published ${dateLabel(lecture.publishedAt)}`),
    el('span', '', `Audio ${durationLabel(lecture.durationSeconds)}`),
  );
  card.append(meta);
  const attendance = el('p', 'student-lecture-card__attendance', attendanceMessage(lecture));
  card.append(attendance);
  const actions = el('div', 'student-lecture-card__actions');
  const open = el('a', 'student-button student-button--primary', lecture.progress.started ? 'Continue learning' : 'Start lecture');
  open.href = lectureUrl(lecture.id);
  actions.append(open);
  card.append(actions);
  return card;
}

function empty(title, message) {
  const panel = el('section', 'student-empty');
  panel.append(el('span', 'student-empty__icon', 'PHS'), el('h3', '', title), el('p', '', message));
  return panel;
}

function renderDashboard(content) {
  const stats = el('section', 'student-metrics');
  stats.setAttribute('aria-label', 'Learning overview');
  stats.append(
    metric('Available lectures', data.summary.availableLectures, 'Published course materials', 'L'),
    metric('Started', data.summary.lecturesStarted, 'Lectures with saved listening progress', '▶'),
    metric('Completed', data.summary.lecturesCompleted, 'All unique audio listened', '✓'),
    metric('Attendance', data.summary.attendanceRecords, 'Confirmed records', 'A'),
  );
  content.append(stats);

  const latest = [...data.lectures]
    .filter((lecture) => lecture.progress.started)
    .sort((a, b) => (b.progress.lastAccessedAt || '').localeCompare(a.progress.lastAccessedAt || ''))[0];
  const continueSection = el('section', 'student-panel student-continue');
  continueSection.append(sectionTitle('Continue learning', 'Your most recently accessed lecture.'));
  if (latest) {
    const body = el('div', 'student-continue__body');
    const copy = el('div', 'student-continue__copy');
    copy.append(el('p', 'student-eyebrow', latest.topic), el('h3', '', latest.title), progressLine(latest));
    if (latest.progress.lastAccessedAt) {
      copy.append(el('p', 'student-muted', `Last accessed ${dateLabel(latest.progress.lastAccessedAt, { time: true })}`));
    }
    const button = el('a', 'student-button student-button--primary', 'Continue lecture');
    button.href = lectureUrl(latest.id);
    body.append(copy, button);
    continueSection.append(body);
  } else {
    continueSection.append(empty('Ready when you are', 'Open a lecture to start building your listening progress.'));
  }
  content.append(continueSection);

  const listSection = el('section', 'student-panel');
  const head = el('div', 'student-list-heading');
  head.append(sectionTitle('Available lectures', 'Published PHS materials stay available after attendance closes.'));
  const all = el('button', 'student-button student-button--secondary', 'View all');
  all.type = 'button';
  all.addEventListener('click', () => navigate('lectures'));
  head.append(all);
  listSection.append(head);
  const list = el('div', 'student-lecture-list');
  const lectures = data.lectures.slice(0, 3);
  if (lectures.length) lectures.forEach((lecture) => list.append(lectureCard(lecture)));
  else list.append(empty('No lectures published yet', 'Your lecturer’s published lectures will appear here.'));
  listSection.append(list);
  content.append(listSection);

  const notifications = data.notifications.slice(0, 4);
  const notificationSection = el('section', 'student-panel');
  notificationSection.append(sectionTitle('Updates', 'A quick view of recent lecture and attendance activity.'));
  if (notifications.length) {
    const listItems = el('div', 'student-notifications');
    for (const notification of notifications) {
      const item = el('article', 'student-notification');
      item.append(
        el('span', 'student-notification__mark', notification.kind === 'attendance_recorded' ? '✓' : '•'),
        el('div', 'student-notification__copy'),
      );
      item.querySelector('.student-notification__copy').append(
        el('strong', '', notification.title),
        el('span', '', notification.message),
        el('time', '', dateLabel(notification.createdAt, { time: true })),
      );
      listItems.append(item);
    }
    notificationSection.append(listItems);
  } else {
    notificationSection.append(empty('You’re all caught up', 'New lecture and attendance updates will appear here.'));
  }
  content.append(notificationSection);
}

function renderLectures(content, progressOnly = false) {
  const heading = progressOnly
    ? sectionTitle('My progress', 'Track unique audio listening and see which lectures still need attention.')
    : sectionTitle('My lectures', 'Open any published lecture to study its audio and slides.');
  const filters = el('section', 'student-filters');
  const searchLabel = el('label', 'student-search');
  searchLabel.append(el('span', '', 'Search lectures'));
  const search = el('input', 'student-input');
  search.type = 'search';
  search.value = state.term;
  search.placeholder = 'Title or topic';
  search.setAttribute('aria-label', 'Search by lecture title or topic');
  search.addEventListener('input', () => {
    state.term = search.value;
    render();
    const replacement = document.querySelector('.student-input');
    replacement?.focus();
    replacement?.setSelectionRange(state.term.length, state.term.length);
  });
  searchLabel.append(search);
  filters.append(searchLabel);
  content.append(heading, filters);

  const term = state.term.trim().toLowerCase();
  const lectures = data.lectures.filter((lecture) => (
    !term || `${lecture.title} ${lecture.topic}`.toLowerCase().includes(term)
  ));
  const list = el('div', 'student-lecture-list');
  if (lectures.length) lectures.forEach((lecture) => list.append(lectureCard(lecture)));
  else list.append(empty(
    data.lectures.length ? 'No matching lectures' : 'No lectures published yet',
    data.lectures.length ? 'Try another title or topic.' : 'Your lecturer’s published lectures will appear here.',
  ));
  content.append(list);
}

function renderAttendance(content) {
  content.append(sectionTitle('My attendance', 'Your confirmed attendance remains available here after each attendance window closes.'));
  const summary = el('section', 'student-metrics student-metrics--compact');
  summary.append(
    metric('Recorded', data.summary.attendanceRecords, 'Confirmed attendance', '✓'),
    metric('Available lectures', data.summary.availableLectures, 'Published materials', 'L'),
    metric('Open opportunities', data.summary.pendingAttendanceOpportunities, 'Windows currently open', 'A'),
  );
  content.append(summary);
  if (!data.attendanceRecords.length) {
    content.append(empty('No attendance records yet', 'When you meet a lecture’s engagement requirement and mark attendance during its open window, it will appear here.'));
    return;
  }
  const list = el('div', 'student-lecture-list');
  for (const record of data.attendanceRecords) {
    const card = el('article', 'student-attendance-card');
    const heading = el('div', 'student-lecture-card__heading');
    const copy = el('div', 'student-lecture-card__copy');
    copy.append(el('p', 'student-eyebrow', record.topic), el('h3', '', record.title));
    heading.append(copy, el('span', 'student-status student-status--attendance_recorded', 'Recorded'));
    card.append(
      heading,
      el('p', 'student-muted', `Submitted ${dateLabel(record.submittedAt, { time: true })}`),
      el('p', 'student-muted', `${record.engagementPercent}% unique audio engagement at submission`),
    );
    const link = el('a', 'student-button student-button--secondary', 'Open lecture');
    link.href = lectureUrl(record.lectureId);
    card.append(link);
    list.append(card);
  }
  content.append(list);
}

function renderProfile(content) {
  content.append(sectionTitle('My profile', 'Your registration details are managed securely with your student account.'));
  const card = el('section', 'student-panel student-profile');
  const avatar = el('span', 'student-profile__avatar', firstName.slice(0, 1).toUpperCase());
  const details = el('dl', 'student-profile__details');
  for (const [label, value] of [
    ['Full name', data.student.fullName],
    ['Matric number', data.student.matricNumber],
    ['Department', data.student.department],
    ['Email address', data.student.email || '—'],
    ['Course', `${data.course.title} (${data.course.code})`],
  ]) {
    details.append(el('dt', '', label), el('dd', '', value));
  }
  card.append(avatar, details);
  content.append(card, el('p', 'student-muted', 'To protect your academic record, matric number, department and account role cannot be changed here. Contact the lecturer if a registered detail needs correction.'));
}

function render() {
  const content = createShell();
  if (state.view === 'dashboard') renderDashboard(content);
  else if (state.view === 'lectures') renderLectures(content);
  else if (state.view === 'progress') renderLectures(content, true);
  else if (state.view === 'attendance') renderAttendance(content);
  else renderProfile(content);
}

render();
