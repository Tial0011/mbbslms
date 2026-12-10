import { mountNavbar } from '../../components/navbar/navbar.js';
import { createDashboardShell } from '../../components/dashboard-shell/dashboard-shell.js';
import { requireRole } from '../../scripts/guard.js';
import { logout } from '../../services/auth-service.js';
import { listStudentLectures } from '../../services/student-api.js';
import { ROUTES } from '../../scripts/router.js';
import { el, formatMinutes, formatDateTime } from '../../scripts/dom.js';

// Nothing is rendered until the session and role are verified.
const { user, profile } = await requireRole('student');

// The guard's auth watcher redirects to login once sign-out completes.
await mountNavbar('#navbar', { onLogout: logout });

async function loadLectures() {
  try {
    const { lectures } = await listStudentLectures();
    return { lectures };
  } catch (error) {
    return { error };
  }
}

const { lectures, error } = await loadLectures();

document.querySelector('#app').replaceChildren(await createDashboardShell({
  eyebrow: 'Student dashboard',
  heading: `Welcome, ${profile.fullName}`,
  detailsTitle: 'Your details',
  details: [['Department', profile.department], ['Matric number', profile.matricNumber], ['Email', user.email]],
  sectionTitle: 'PHS lectures',
  sectionContent: renderLectures(lectures, error),
}));

function renderLectures(items, loadError) {
  if (loadError) {
    const box = el('div', 'lecture-empty');
    box.append(el('p', '', 'Your lectures could not be loaded.'));
    if (loadError.message) box.append(el('p', 'lecture-empty__detail', loadError.message));
    box.append(el('p', '', 'Check your connection and try again.'));
    const retry = el('button', 'lecture-empty__retry', 'Try again');
    retry.type = 'button';
    retry.addEventListener('click', () => window.location.reload());
    box.append(retry);
    return box;
  }
  if (!items?.length) {
    return el('p', 'lecture-empty', 'No lectures are open right now. They appear here as soon as your lecturer publishes one.');
  }

  const list = el('div', 'lecture-list');
  for (const lecture of items) list.append(renderLecture(lecture));
  return list;
}

function renderLecture(lecture) {
  const tile = el('article', 'lecture-tile');
  const needed = lecture.minEngagementPercent || 100;
  const percent = Math.min(100, Number(lecture.progress?.engagementPercent) || 0);
  const unlocked = Boolean(lecture.progress?.thresholdMet) || percent >= needed;
  const submitted = Boolean(lecture.attendance);

  const head = el('div', 'lecture-tile__head');
  const copy = el('div', 'lecture-tile__copy');
  copy.append(el('p', 'lecture-tile__eyebrow', 'Physiology · PHS'));
  copy.append(el('h3', 'lecture-tile__title', lecture.title));
  if (lecture.topic) copy.append(el('p', 'lecture-tile__topic', lecture.topic));

  const badge = el('span', `lecture-tile__badge${submitted ? ' is-done' : unlocked ? ' is-ready' : ''}`);
  badge.textContent = submitted ? 'Attendance marked' : unlocked ? 'Ready for attendance' : percent > 0 ? 'In progress' : 'Not started';
  head.append(copy, badge);

  const meta = el('div', 'lecture-tile__meta');
  const facts = [];
  if (lecture.audio?.durationSeconds) facts.push(`${formatMinutes(lecture.audio.durationSeconds)} recording`);
  if (lecture.slides) facts.push(`${lecture.slides.format.toUpperCase()} slides`);
  if (lecture.availableUntil) facts.push(`Open until ${formatDateTime(lecture.availableUntil)}`);
  for (const fact of facts) meta.append(el('span', 'lecture-tile__fact', fact));

  const progress = el('div', 'lecture-tile__progress');
  const track = el('div', 'lecture-tile__track');
  const fill = el('span', 'lecture-tile__fill');
  fill.style.width = `${percent}%`;
  track.dataset.met = String(unlocked);
  track.append(fill);
  const label = el('p', 'lecture-tile__label',
    submitted
      ? 'Thanks — your attendance is recorded.'
      : `${Math.round(percent)}% listened · ${needed}% needed for attendance`);
  progress.append(track, label);

  const open = el('a', 'lecture-tile__open', submitted ? 'Open lecture again' : 'Open lecture');
  open.href = `${ROUTES.studentLecture}?lectureId=${encodeURIComponent(lecture.id)}`;

  tile.append(head, meta, progress, open);
  return tile;
}
