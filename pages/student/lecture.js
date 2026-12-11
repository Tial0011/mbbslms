import { mountNavbar } from '../../components/navbar/navbar.js';
import { createSlideViewer } from '../../components/slide-viewer/slide-viewer.js';
import { createNotice } from '../../components/notice/notice.js';
import { requireRole } from '../../scripts/guard.js';
import { logout } from '../../services/auth-service.js';
import { ROUTES } from '../../scripts/router.js';
import { friendlyError } from '../../services/errors.js';
import { getMediaUrl, getStudentLecture, submitAttendance, submitProgress } from '../../services/student-api.js';
import { progressPayload } from '../../scripts/intervals.js';
import { el, formatClock, formatDateTime, formatMinutes } from '../../scripts/dom.js';

const app = document.querySelector('#app');
const lectureId = new URLSearchParams(window.location.search).get('lectureId') || '';
// Progress is written to the server at most once every 12 minutes. Pause,
// seek, tab hide and page close still flush immediately, so no listening time
// is lost; this only caps the background write volume.
const FLUSH_EVERY_MS = 720000;
const PAGE_KEY_PREFIX = 'phs:slide-page:';

const state = {
  lecture: null,
  viewer: null,
  audio: null,
  durationLimit: Infinity,
  progress: { engagementPercent: 0, thresholdMet: false },
  attendance: null,
  pending: [],
  lastPosition: null,
  wasPlaying: false,
  sending: false,
  refreshing: false,
  refreshAttempts: 0,
  flushTimer: 0,
  attendanceButton: null,
  progressBar: null,
  progressValue: null,
  progressHint: null,
  alert: null,
  dockProgress: null,
  dockStatus: null,
  playButton: null,
  seek: null,
  currentTime: null,
  durationTime: null,
};

await requireRole('student');
await mountNavbar('#navbar', { onLogout: logout });

if (!lectureId) {
  app.replaceChildren(await createNotice({
    title: 'No lecture selected',
    message: 'Choose a lecture from your dashboard to start.',
    actions: [{ label: 'Back to dashboard', onClick: () => window.location.assign(ROUTES.studentDashboard) }],
  }));
} else {
  load();
}

async function load() {
  app.replaceChildren(el('div', 'loader', 'Loading lecture…'));
  try {
    const { lecture } = await getStudentLecture(lectureId);
    state.lecture = lecture;
    state.progress = { engagementPercent: 0, thresholdMet: false, ...lecture.progress };
    state.attendance = lecture.attendance;
    render(lecture);
  } catch (error) {
    app.replaceChildren(await createNotice({
      title: 'This lecture could not be opened',
      message: error?.message || friendlyError(error),
      actions: [
        { label: 'Try again', onClick: () => window.location.reload() },
        { label: 'Back to dashboard', secondary: true, onClick: () => window.location.assign(ROUTES.studentDashboard) },
      ],
    }));
  }
}

function render(lecture) {
  const page = el('div', 'lecture');

  // Back link + heading
  const header = el('header', 'lecture__header');
  const back = el('a', 'lecture__back', '← All lectures');
  back.href = ROUTES.studentDashboard;

  const heading = el('div', 'lecture__heading');
  heading.append(el('p', 'lecture__eyebrow', 'PHS · Physiology'));
  const title = el('h1', 'lecture__title', lecture.title);
  heading.append(title);
  if (lecture.topic) heading.append(el('p', 'lecture__topic', lecture.topic));

  const chips = el('div', 'lecture__chips');
  if (lecture.audio?.durationSeconds) chips.append(chip(`${formatMinutes(lecture.audio.durationSeconds)} audio`));
  if (lecture.slides) chips.append(chip(`${lecture.slides.format.toUpperCase()} slides`));
  if (lecture.availableUntil) chips.append(chip(`Open until ${formatDateTime(lecture.availableUntil)}`));
  if (state.attendance) chips.append(chip('Attendance marked', 'is-done'));

  header.append(back, heading, chips);

  const layout = el('div', 'lecture__layout');
  const main = el('div', 'lecture__main');
  main.append(buildSlides());

  const aside = el('aside', 'lecture__aside');
  aside.append(buildProgressCard(lecture), buildAboutCard(lecture));

  layout.append(main, aside);
  page.append(header, layout);
  if (lecture.audio) page.append(buildAudioDock(lecture));

  app.replaceChildren(page);
  updateProgressUi();

  if (lecture.slides) mountSlides(lecture);
  if (lecture.audio) attachAudio(lecture);
}

function chip(text, modifier = '') {
  return el('span', `lecture__chip${modifier ? ` lecture__chip--${modifier}` : ''}`, text);
}

function buildSlides() {
  const card = el('section', 'lecture__stage-card');
  const host = el('div', 'lecture__viewer-host');
  host.dataset.viewerHost = 'true';
  host.append(el('div', 'loader', 'Preparing slides…'));
  card.append(host);
  return card;
}

async function mountSlides(lecture) {
  const host = document.querySelector('[data-viewer-host]');
  if (!host) return;
  try {
    const viewer = await createSlideViewer({
      url: lecture.slides.url,
      format: lecture.slides.format,
      title: lecture.title,
      startPage: readSavedPage(lecture.id),
      refreshUrl: async () => (await getMediaUrl(lectureId, 'slides')).url,
      onPageChange: (page, count) => {
        if (page > 0 && count > 0) savePage(lecture.id, page, count);
      },
    });
    state.viewer = viewer;
    host.replaceChildren(viewer.element);
  } catch (error) {
    console.error('Slide viewer failed:', error);
    host.replaceChildren(el('p', 'lecture__note', 'The slides could not be loaded. Use the download button or the audio recording.'));
  }
}

function readSavedPage(id) {
  try {
    const saved = Number(window.localStorage.getItem(`${PAGE_KEY_PREFIX}${id}`));
    return Number.isInteger(saved) && saved > 0 ? saved : 1;
  } catch {
    return 1;
  }
}

function savePage(id, page, count) {
  try {
    if (page >= count) window.localStorage.removeItem(`${PAGE_KEY_PREFIX}${id}`);
    else window.localStorage.setItem(`${PAGE_KEY_PREFIX}${id}`, String(page));
  } catch {
    /* storage can be unavailable; remembering the page is optional */
  }
}

function buildProgressCard(lecture) {
  const card = el('section', 'lecture__card');
  card.append(el('h2', 'lecture__card-title', 'Your progress'));

  const meter = el('div', 'lecture__meter');
  state.progressValue = el('strong', 'lecture__meter-value', '0%');
  meter.append(state.progressValue, el('span', 'lecture__meter-label', 'listened'));
  state.progressBar = el('div', 'lecture__bar');
  state.progressBar.append(el('span', 'lecture__bar-fill'));
  state.progressHint = el('p', 'lecture__hint');
  state.alert = el('p', 'lecture__alert');
  state.alert.hidden = true;

  state.attendanceButton = el('button', 'lecture__attendance');
  state.attendanceButton.type = 'button';
  state.attendanceButton.addEventListener('click', markAttendance);

  card.append(meter, state.progressBar, state.progressHint, state.attendanceButton, state.alert);
  return card;
}

function buildAboutCard(lecture) {
  const card = el('section', 'lecture__card lecture__card--muted');
  card.append(el('h2', 'lecture__card-title', 'About this lecture'));
  card.append(el('p', 'lecture__description', lecture.description || 'No description was added.'));
  const facts = el('dl', 'lecture__facts');
  const add = (term, value) => {
    if (!value) return;
    facts.append(el('dt', '', term), el('dd', '', value));
  };
  add('Audio', lecture.audio
    ? (lecture.audio.durationSeconds ? formatMinutes(lecture.audio.durationSeconds) : lecture.audio.format?.toUpperCase() || 'Uploaded')
    : 'Not uploaded');
  add('Slides', lecture.slides ? lecture.slides.format.toUpperCase() : 'Not uploaded');
  add('Closes', formatDateTime(lecture.availableUntil));
  card.append(facts);
  return card;
}

function buildAudioDock(lecture) {
  const dock = el('div', 'audiodock');
  const inner = el('div', 'audiodock__inner');

  const meta = el('div', 'audiodock__meta');
  meta.append(el('span', 'audiodock__eyebrow', 'Audio recording'));
  state.dockStatus = el('span', 'audiodock__status', 'Ready');
  meta.append(state.dockStatus);

  state.playButton = el('button', 'audiodock__play', '▶');
  state.playButton.type = 'button';
  state.playButton.setAttribute('aria-label', 'Play recording');
  state.playButton.addEventListener('click', togglePlay);

  const track = el('div', 'audiodock__track');
  state.seek = el('input', 'audiodock__seek');
  state.seek.type = 'range';
  state.seek.min = '0';
  state.seek.max = '0';
  state.seek.step = '0.1';
  state.seek.value = '0';
  state.seek.setAttribute('aria-label', 'Recording position');
  state.seek.addEventListener('input', onSeekInput);
  const times = el('div', 'audiodock__times');
  state.currentTime = el('span', '', '0:00');
  state.durationTime = el('span', '', formatClock(lecture.audio.durationSeconds));
  times.append(state.currentTime, state.durationTime);
  track.append(state.seek, times);

  const extra = el('div', 'audiodock__extra');
  const speedLabel = el('label', 'audiodock__speed');
  speedLabel.append(el('span', '', 'Speed'));
  const speed = el('select');
  for (const rate of ['0.75', '1', '1.25', '1.5', '2']) {
    const option = el('option', '', `${Number(rate)}×`);
    option.value = rate;
    if (rate === '1') option.selected = true;
    speed.append(option);
  }
  speed.setAttribute('aria-label', 'Playback speed');
  speedLabel.append(speed);
  extra.append(speedLabel);

  state.dockProgress = el('span', 'audiodock__percent', '0%');
  meta.append(state.dockProgress);

  inner.append(meta, state.playButton, track, extra);
  dock.append(inner);

  speed.addEventListener('change', () => {
    if (!state.audio) return;
    state.audio.playbackRate = Number(speed.value);
  });

  return dock;
}

function attachAudio(lecture) {
  const audio = new Audio();
  audio.preload = 'auto';
  audio.src = lecture.audio.url;
  state.audio = audio;

  const serverDuration = Number(lecture.audio.durationSeconds) || 0;
  state.durationLimit = serverDuration || Infinity;

  audio.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      state.seek.max = String(Math.floor(audio.duration));
      state.durationTime.textContent = formatClock(audio.duration);
      // Prefer the server's length, but still report when it is missing so the
      // server can answer with a clear "duration unavailable" reason.
      state.durationLimit = serverDuration ? Math.min(serverDuration, audio.duration) : audio.duration;
    }
    updateSeekFill(0, 0);
    setDockStatus('Ready');
  });
  audio.addEventListener('play', () => {
    state.wasPlaying = true;
    state.lastPosition = audio.currentTime;
    state.playButton.textContent = '❚❚';
    state.playButton.setAttribute('aria-label', 'Pause recording');
    setDockStatus('Listening');
  });
  audio.addEventListener('pause', () => {
    state.wasPlaying = false;
    state.playButton.textContent = '▶';
    state.playButton.setAttribute('aria-label', 'Play recording');
    setDockStatus(audio.ended ? 'Finished' : 'Paused');
    flushProgress();
  });
  audio.addEventListener('ended', () => {
    setDockStatus('Finished');
    state.playButton.textContent = '▶';
  });
  audio.addEventListener('seeking', () => { state.lastPosition = null; });
  audio.addEventListener('seeked', () => { state.lastPosition = audio.currentTime; });
  audio.addEventListener('timeupdate', onTimeUpdate);
  audio.addEventListener('error', () => {
    if (state.refreshing) return;
    setDockStatus('Refreshing link…');
    refreshAudioUrl();
  });

  if (!serverDuration) {
    setDockStatus('Progress not tracked');
  }
  state.flushTimer = window.setInterval(flushProgress, FLUSH_EVERY_MS);
  window.addEventListener('pagehide', flushProgress);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushProgress();
  });
}

async function refreshAudioUrl() {
  if (!state.audio || state.refreshing) return;
  const audio = state.audio;
  // Never start playback on our own: only resume if the student was playing.
  const wasPlaying = state.wasPlaying === true;
  const position = audio.currentTime;
  state.refreshing = true;
  try {
    const { url } = await getMediaUrl(lectureId, 'audio');
    state.refreshAttempts = 0;
    audio.src = url;
    audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(position) && position > 0) audio.currentTime = position;
      state.lastPosition = position;
      setDockStatus('Ready');
      if (wasPlaying) audio.play().catch(() => setDockStatus('Press play to continue'));
    }, { once: true });
    audio.load();
  } catch {
    state.refreshAttempts += 1;
    setDockStatus(state.refreshAttempts > 2
      ? 'Recording unavailable. Reload the page.'
      : 'Connection problem. Press play to retry.');
  } finally {
    state.refreshing = false;
  }
}

function togglePlay() {
  const audio = state.audio;
  if (!audio) return;
  if (audio.paused) audio.play().catch(() => setDockStatus('Could not start the recording'));
  else audio.pause();
}

function onSeekInput() {
  const audio = state.audio;
  if (!audio) return;
  const value = Number(state.seek.value) || 0;
  audio.currentTime = value;
  state.lastPosition = value;
  state.currentTime.textContent = formatClock(value);
  updateSeekFill(value, Number(state.seek.max) || value);
}

function onTimeUpdate() {
  const audio = state.audio;
  if (!audio) return;
  const now = audio.currentTime;

  if (state.lastPosition === null) {
    state.lastPosition = now;
  } else {
    const delta = now - state.lastPosition;
    if (!audio.paused && delta > 0 && delta <= 3) {
      state.pending.push({ start: state.lastPosition, end: now });
    }
    state.lastPosition = now;
  }

  state.seek.value = String(now);
  state.currentTime.textContent = formatClock(now);
  updateSeekFill(now, Number(state.seek.max) || now);
}

function updateSeekFill(value, max) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  state.seek.style.setProperty('--played', `${percent}%`);
}

async function flushProgress() {
  const audio = state.audio;
  if (!audio || state.sending || state.pending.length === 0) return;
  // The progress endpoint needs the recording length; without it, there is
  // nothing meaningful to report yet.
  if (!Number.isFinite(state.durationLimit) || state.durationLimit <= 0) return;
  const payload = progressPayload(state.pending, state.durationLimit);
  state.pending = [];
  if (payload.length === 0) return;

  state.sending = true;
  try {
    const { progress } = await submitProgress(lectureId, payload);
    state.progress = { ...state.progress, ...progress };
    updateProgressUi();
  } catch (error) {
    if (error.code === 'duration_unavailable') {
      // Retrying cannot help: the lecture has no stored recording length, so
      // stop the loop and tell the student instead of showing a dead 0%.
      state.pending = [];
      state.durationLimit = 0;
      showAlert('Listening is not being counted yet: the server has no length for this recording. Ask your lecturer to re-upload the audio, then reload this page.');
      setDockStatus('Progress unavailable');
      return;
    }
    // Keep the data so the next flush can try again (unless it was rejected).
    if (error.status >= 400 && error.status < 500) {
      console.warn('Progress rejected:', error.message);
    } else {
      state.pending.push(...payload);
    }
  } finally {
    state.sending = false;
  }
}

function updateProgressUi() {
  if (!state.progressBar) return;
  const percent = Math.min(100, Number(state.progress.engagementPercent) || 0);
  const needed = state.lecture?.minEngagementPercent || 100;
  const unlocked = state.progress.thresholdMet || percent >= needed;

  state.progressValue.textContent = `${Math.round(percent)}%`;
  state.progressBar.querySelector('.lecture__bar-fill').style.width = `${percent}%`;
  state.progressBar.dataset.met = String(unlocked);
  if (state.dockProgress) state.dockProgress.textContent = `${Math.round(percent)}%`;

  const submitted = Boolean(state.attendance);
  if (!state.lecture?.audio) {
    state.progressHint.textContent = 'No recording was uploaded, so attendance cannot be tracked for this lecture.';
    state.attendanceButton.textContent = 'Attendance unavailable';
    state.attendanceButton.disabled = true;
    state.attendanceButton.dataset.state = 'locked';
    return;
  }
  if (submitted) {
    state.progressHint.textContent = `Attendance recorded ${formatDateTime(state.attendance.submittedAt)}.`;
    state.attendanceButton.textContent = 'Attendance marked';
    state.attendanceButton.disabled = true;
    state.attendanceButton.dataset.state = 'done';
  } else {
    state.progressHint.textContent = unlocked
      ? 'You have listened enough to mark attendance.'
      : `Listen to at least ${needed}% of the recording to unlock attendance.`;
    state.attendanceButton.textContent = unlocked ? 'Mark attendance' : 'Attendance locked';
    state.attendanceButton.disabled = !unlocked;
    state.attendanceButton.dataset.state = unlocked ? 'ready' : 'locked';
  }
}

async function markAttendance() {
  if (!state.attendanceButton) return;
  state.attendanceButton.disabled = true;
  state.attendanceButton.textContent = 'Saving…';
  state.alert.hidden = true;
  try {
    await flushProgress();
    const result = await submitAttendance(lectureId);
    state.attendance = { submittedAt: result.submittedAt };
    updateProgressUi();
  } catch (error) {
    showAlert(error?.message || friendlyError(error));
    updateProgressUi();
  }
}

function showAlert(message) {
  if (!state.alert) return;
  state.alert.textContent = message;
  state.alert.hidden = false;
}

function setDockStatus(message) {
  if (state.dockStatus) state.dockStatus.textContent = message;
}
