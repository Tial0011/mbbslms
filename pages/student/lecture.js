import { createNotice } from '../../components/notice/notice.js';
import { requireRole } from '../../scripts/guard.js';
import { ROUTES } from '../../scripts/router.js';
import { logout } from '../../services/auth-service.js';
import { getStudentAudioCopy, saveStudentAudioCopy } from '../../services/student-audio-cache.js';
import {
  getStudentLecture,
  getStudentMediaUrl,
  submitStudentAttendance,
  submitStudentProgress,
} from '../../services/student-api.js';
import {
  enqueueStudentProgress,
  getPendingStudentProgress,
  pendingStudentSeconds,
  removePendingStudentProgress,
  splitProgressIntervals,
} from '../../services/student-progress-store.js';
import { mountNavbar } from '../../components/navbar/navbar.js';

const app = document.querySelector('#lecture-app');
const lectureId = new URLSearchParams(location.search).get('lectureId');
const PROGRESS_SYNC_INTERVAL_MS = 2 * 60 * 1000;
const { user } = await requireRole('student');
await mountNavbar('#navbar', {
  onLogout: logout,
  variant: 'student',
  backLink: { href: ROUTES.studentDashboard, label: 'Lectures' },
});

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function dateLabel(value, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
  }).format(date);
}

function timeLabel(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const remainder = whole % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function bytesLabel(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

function attachFreshMediaLink(link, id, kind, defaultLabel) {
  link.addEventListener('click', async (event) => {
    event.preventDefault();
    const popup = window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    link.textContent = 'Preparing file…';
    link.removeAttribute('aria-label');
    try {
      const response = await getStudentMediaUrl(id, kind);
      if (popup) popup.location.href = response.url;
      else location.assign(response.url);
      link.textContent = defaultLabel;
    } catch (error) {
      popup?.close();
      link.textContent = 'Could not open file';
      link.setAttribute('aria-label', error.message || 'Could not open file');
    }
  });
}

async function showError(title, message, retry) {
  const actions = retry ? [{ label: 'Try again', onClick: retry }] : [];
  app.replaceChildren(await createNotice({ title, message, actions }));
}

if (!lectureId) {
  await showError('Lecture not selected', 'Return to your lectures and choose a lecture to study.', () => {
    location.replace(ROUTES.studentDashboard);
  });
} else {
  try {
    const result = await getStudentLecture(lectureId);
    renderLecture(result.lecture);
  } catch (error) {
    await showError('Could not open this lecture', error.message || 'Check your connection and try again.', () => location.reload());
  }
}

function mergeLocalIntervals(intervals) {
  const sorted = intervals
    .filter((interval) => Number.isFinite(interval?.start)
      && Number.isFinite(interval?.end) && interval.end > interval.start)
    .map(({ start, end }) => ({ start, end }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const interval of sorted) {
    const previous = merged.at(-1);
    if (!previous || interval.start > previous.end) merged.push(interval);
    else previous.end = Math.max(previous.end, interval.end);
  }
  return merged;
}

function renderLecture(initialLecture) {
  const lecture = initialLecture;
  document.title = `${lecture.title} | PHS LMS`;
  const page = el('div', 'student-lecture-page');
  const heading = el('header', 'student-lecture-heading');
  heading.append(
    el('p', 'student-eyebrow', 'PHYSIOLOGY · PHS'),
    el('h1', '', lecture.title),
    el('p', '', lecture.topic),
  );
  const columns = el('div', 'student-learning-grid');
  if (!lecture.video?.url) columns.classList.add('student-learning-grid--single');
  const left = el('div', 'student-learning-column');
  const right = el('div', 'student-learning-column');
  page.append(heading, columns);
  columns.append(left, right);

  const audioCard = el('section', 'student-study-audio');
  audioCard.append(el('h3', '', 'Lecture audio'));
  const audioFile = el('div', 'student-audio-file');
  audioFile.append(
    el('span', 'student-audio-file__icon', 'AUDIO'),
    el('div', 'student-audio-file__meta'),
  );
  audioFile.querySelector('.student-audio-file__meta').append(
    el('strong', '', lecture.audio?.originalFilename || `Lecture recording.${lecture.audio?.format || 'audio'}`),
    el('span', '', [String(lecture.audio?.format || 'audio').toUpperCase(), bytesLabel(lecture.audio?.bytes)].filter(Boolean).join(' · ')),
  );
  const media = el('audio', 'student-audio');
  media.preload = 'metadata';
  let streamAudioUrl = lecture.audio?.url || '';
  media.src = streamAudioUrl;
  media.setAttribute('aria-label', `Audio recording for ${lecture.title}`);
  media.setAttribute('playsinline', '');
  const controls = el('div', 'student-audio__controls');
  const skipBack = el('button', 'student-audio__skip', '−10');
  skipBack.type = 'button';
  skipBack.disabled = true;
  skipBack.setAttribute('aria-label', 'Go back 10 seconds');
  const play = el('button', 'student-audio__play', '▶');
  play.type = 'button';
  play.setAttribute('aria-label', 'Play lecture audio');
  const skipForward = el('button', 'student-audio__skip', '+10');
  skipForward.type = 'button';
  skipForward.disabled = true;
  skipForward.setAttribute('aria-label', 'Go forward 10 seconds');
  const speed = el('button', 'student-audio__speed', '1×');
  speed.type = 'button';
  speed.setAttribute('aria-label', 'Playback speed');
  controls.append(skipBack, play, skipForward, speed);
  const seek = el('input', 'student-audio__seek');
  seek.type = 'range';
  seek.min = '0';
  seek.max = '1';
  seek.value = '0';
  seek.disabled = true;
  seek.setAttribute('aria-label', 'Audio playback position');
  const times = el('div', 'student-audio__time-row');
  const currentTime = el('span', '', '0:00');
  const totalTime = el('span', '', '—:—');
  times.append(currentTime, totalTime);
  const audioTimeline = el('div', 'student-audio__timeline');
  audioTimeline.append(
    seek,
    times,
    el('p', 'student-audio__seek-hint', 'Drag to move through the recording, or use −10 / +10 for quick adjustments.'),
  );
  const volumeLabel = el('label', 'student-audio__volume');
  volumeLabel.append(el('span', '', 'Volume'));
  const volume = el('input');
  volume.type = 'range';
  volume.min = '0';
  volume.max = '1';
  volume.step = '0.05';
  volume.value = '1';
  volume.setAttribute('aria-label', 'Audio volume');
  volumeLabel.append(volume);
  const audioDock = el('div', 'student-audio-dock');
  audioDock.hidden = true;
  audioDock.setAttribute('aria-label', 'Compact lecture audio player');
  const dockPlay = el('button', 'student-audio-dock__play', '▶');
  dockPlay.type = 'button';
  dockPlay.setAttribute('aria-label', 'Play lecture audio');
  const dockContent = el('div', 'student-audio-dock__content');
  const dockHeading = el('div', 'student-audio-dock__heading');
  dockHeading.append(
    el('strong', '', lecture.title),
    el('span', 'student-audio-dock__time', '0:00 / —:—'),
  );
  const dockSeek = el('input', 'student-audio-dock__seek');
  dockSeek.type = 'range';
  dockSeek.min = '0';
  dockSeek.max = '1';
  dockSeek.value = '0';
  dockSeek.disabled = true;
  dockSeek.setAttribute('aria-label', 'Compact audio playback position');
  dockContent.append(dockHeading, dockSeek);
  audioDock.append(dockPlay, dockContent);
  const status = el('p', 'student-audio__status', lecture.audio?.durationSeconds
    ? 'Ready to play. Your confirmed unique listening progress is saved as you go.'
    : 'Audio duration is unavailable, so listening progress cannot be confirmed yet.');
  status.setAttribute('role', 'status');
  const offlineAudioStatus = el('p', 'student-audio__download', 'Checking for an offline audio copy…');
  offlineAudioStatus.setAttribute('role', 'status');
  offlineAudioStatus.setAttribute('aria-live', 'polite');
  const syncStatus = el('p', 'student-audio__network', 'Checking saved progress…');
  syncStatus.setAttribute('role', 'status');
  audioCard.append(audioFile, media, audioTimeline, controls, volumeLabel, status, offlineAudioStatus, syncStatus);

  const progressCard = el('section', 'student-learning-card');
  progressCard.append(el('h2', '', 'Listening progress'));
  const percent = el('strong', 'student-progress__top', `${Math.round(lecture.progress.engagementPercent)}% confirmed unique audio`);
  const progressTrack = el('div', 'student-progress__track');
  progressTrack.setAttribute('role', 'progressbar');
  progressTrack.setAttribute('aria-label', 'Confirmed unique audio progress');
  progressTrack.setAttribute('aria-valuemin', '0');
  progressTrack.setAttribute('aria-valuemax', '100');
  const progressFill = el('span', 'student-progress__fill');
  progressTrack.append(progressFill);
  const eligibility = el('div', 'student-eligibility');
  const eligibilityMessage = el('p', 'student-eligibility__message');
  const attendanceButton = el('button', 'student-button student-button--primary student-eligibility__button', 'Mark My Attendance');
  attendanceButton.type = 'button';
  attendanceButton.disabled = true;
  eligibility.append(eligibilityMessage, attendanceButton);
  progressCard.append(percent, progressTrack, eligibility);

  const infoCard = el('section', 'student-learning-card');
  infoCard.append(el('h2', '', 'About this lecture'), el('p', 'student-lecture-description', lecture.description));
  const info = el('dl', 'student-lecture-info');
  for (const [label, value] of [
    ['Course', 'Physiology (PHS)'],
    ['Attendance threshold', `${lecture.minEngagementPercent}% unique audio`],
    ['Attendance window', `${dateLabel(lecture.attendanceStartsAt, true)} – ${dateLabel(lecture.attendanceClosesAt, true)}`],
    ['Materials', 'Available while this lecture is published'],
  ]) info.append(el('dt', '', label), el('dd', '', value));
  infoCard.append(info);
  left.append(progressCard, infoCard);

  const slidesCard = el('div', 'student-study-slides');
  const slidesHeader = el('div', 'student-slides-heading');
  slidesHeader.append(el('h2', '', 'Presentation slides'));
  if (lecture.slides?.url) {
    const slidesLink = el('a', 'student-button student-button--secondary', 'Open / download');
    slidesLink.href = lecture.slides.url;
    slidesLink.target = '_blank';
    slidesLink.rel = 'noopener noreferrer';
    attachFreshMediaLink(slidesLink, lecture.id, 'slides', 'Open / download');
    slidesHeader.append(slidesLink);
  }
  slidesCard.append(slidesHeader);
  const slidesContent = createSlideViewer(lecture.slides);
  slidesCard.append(slidesContent);
  const studyCard = el('section', 'student-learning-card student-study-card');
  const studyIntro = el('div', 'student-study-card__intro');
  studyIntro.append(
    el('h2', '', 'Study with audio and slides'),
    el('p', '', 'Slides come first on phones and tablets. Choose a slide, then use the recording timeline below to find the lecturer’s explanation.'),
  );
  const studyLayout = el('div', 'student-study-layout');
  studyLayout.append(slidesCard, audioCard);
  studyCard.append(studyIntro, studyLayout);
  page.insertBefore(studyCard, columns);
  if (lecture.video?.url) {
    const videoCard = el('section', 'student-learning-card');
    videoCard.append(el('h2', '', 'Optional lecture video'));
    const video = el('video', 'student-video');
    video.controls = true;
    video.preload = 'metadata';
    video.src = lecture.video.url;
    video.setAttribute('aria-label', `Optional video for ${lecture.title}`);
    const videoStatus = el('p', 'student-audio__status');
    videoStatus.setAttribute('role', 'status');
    let videoRecoveryInFlight = false;
    video.addEventListener('error', async () => {
      if (videoRecoveryInFlight) {
        videoRecoveryInFlight = false;
        videoStatus.textContent = 'The refreshed video could not be loaded. Check your connection or try again.';
        videoStatus.classList.add('is-error');
        return;
      }
      if (Date.now() < mediaExpiries.video - 2000) {
        videoStatus.textContent = 'Video playback failed. Check your connection or try opening the video again.';
        videoStatus.classList.add('is-error');
        return;
      }
      videoRecoveryInFlight = true;
      videoStatus.textContent = 'Refreshing the secure video link…';
      videoStatus.classList.remove('is-error');
      const resumeAt = video.currentTime || 0;
      try {
        const response = await getStudentMediaUrl(lecture.id, 'video');
        mediaExpiries.video = Date.parse(response.expiresAt);
        video.src = response.url;
        video.load();
        video.addEventListener('loadedmetadata', () => {
          video.currentTime = Math.min(resumeAt, video.duration || resumeAt);
          videoStatus.textContent = 'Video link refreshed. Press play to continue.';
          videoRecoveryInFlight = false;
        }, { once: true });
      } catch (error) {
        videoStatus.textContent = error.message || 'The video link could not be refreshed. Try again.';
        videoStatus.classList.add('is-error');
        videoRecoveryInFlight = false;
      }
    });
    videoCard.append(video, videoStatus);
    right.append(videoCard);
  }

  let confirmedPercent = lecture.progress.engagementPercent;
  let confirmedUniqueSeconds = Number(lecture.progress.uniqueSeconds) || 0;
  let pending = null;
  let collected = [];
  let syncInFlight = false;
  let localSavePromise = null;
  let lastProgressSyncAt = Date.now();
  let syncTimer = null;
  let attendanceTimer = null;
  let lastPositionSave = 0;
  let previousPosition = null;
  let previousClock = null;
  let tracking = false;
  let changingAudioSource = false;
  let isSeeking = false;
  let restorePosition = null;
  let metadataLoaded = false;
  let activeAudioSource = 'stream';
  let cachedAudioBlob = null;
  let cachedAudioObjectUrl = null;
  let audioDownloadPromise = null;
  const audioCacheVersion = lecture.audio?.cacheVersion
    || `${lecture.audio?.format || ''}:${lecture.audio?.bytes || 0}:${lecture.audio?.durationSeconds || 0}:${lecture.audio?.originalFilename || ''}`;
  const mediaExpiries = {
    audio: Date.parse(lecture.expiresAt),
    video: Date.parse(lecture.expiresAt),
  };
  let audioRecoveryPromise = null;
  let audioRecoveryAttempted = false;
  const playbackRates = [1, 1.25, 1.5, 2];

  function isLectureComplete() {
    return Number(lecture.durationSeconds) > 0
      && confirmedUniqueSeconds >= Number(lecture.durationSeconds);
  }

  function stopTrackingAtCompletion() {
    if (!isLectureComplete()) return false;
    tracking = false;
    previousPosition = null;
    previousClock = null;
    collected = [];
    status.textContent = 'Topic complete. You can replay the audio; progress tracking has stopped.';
    status.classList.remove('is-error');
    return true;
  }

  function drawProgress() {
    const displayed = Math.max(0, Math.min(100, confirmedPercent));
    percent.textContent = `${Math.round(displayed)}% confirmed unique audio`;
    progressTrack.setAttribute('aria-valuenow', String(Math.round(displayed)));
    progressFill.style.width = `${displayed}%`;
    stopTrackingAtCompletion();
    updateAttendance();
  }

  function updateAttendance() {
    const thresholdMet = lecture.durationSeconds > 0
      && confirmedUniqueSeconds / lecture.durationSeconds * 100 >= Number(lecture.minEngagementPercent);
    if (lecture.attendance.recorded) {
      attendanceButton.disabled = true;
      attendanceButton.textContent = 'Attendance Recorded';
      eligibilityMessage.textContent = `Attendance was recorded ${dateLabel(lecture.attendance.submittedAt, true)} at ${lecture.attendance.engagementPercent}% unique audio engagement.`;
      return;
    }
    if (!lecture.attendanceOpen) {
      attendanceButton.disabled = true;
      attendanceButton.textContent = 'Attendance Closed';
      const opensAt = new Date(lecture.attendanceStartsAt);
      eligibilityMessage.textContent = Number.isFinite(opensAt.getTime()) && opensAt.getTime() > Date.now()
        ? `Attendance opens ${dateLabel(lecture.attendanceStartsAt, true)}. Lecture materials remain available.`
        : 'The attendance window has closed. Published lecture materials remain available.';
      return;
    }
    if (!thresholdMet) {
      attendanceButton.disabled = true;
      attendanceButton.textContent = 'Mark My Attendance';
      eligibilityMessage.textContent = `Complete at least ${lecture.minEngagementPercent}% of unique audio to unlock attendance. Replaying sections does not add progress.`;
      return;
    }
    attendanceButton.disabled = false;
    attendanceButton.textContent = 'Mark My Attendance';
    eligibilityMessage.textContent = 'You’ve met the engagement requirement. Attendance is open; submit it before the window closes.';
  }

  function setSyncMessage(message, kind = '') {
    if (isLectureComplete() && kind !== 'error') {
      message = 'Topic complete. Further listening will not be tracked.';
      kind = '';
    }
    const finishedListening = lecture.attendance.recorded
      || confirmedPercent >= Number(lecture.minEngagementPercent);
    syncStatus.hidden = message === 'Listening progress is synced.' && finishedListening;
    if (syncStatus.hidden) return;
    syncStatus.textContent = message;
    syncStatus.className = `student-audio__network${kind ? ` is-${kind}` : ''}`;
  }

  function addCollectedInterval(start, end) {
    if (isLectureComplete()) return;
    collected = mergeLocalIntervals([...collected, { start, end }]);
  }

  async function flushCollected({ forceSync = false } = {}) {
    if (stopTrackingAtCompletion()) {
      if (forceSync) await syncPending(true);
      return;
    }
    if (localSavePromise) {
      await localSavePromise;
      if (collected.length) return flushCollected({ forceSync });
      if (forceSync) await syncPending(true);
      return;
    }
    if (!collected.length && Date.now() - lastPositionSave < 4000) {
      if (forceSync) await syncPending(true);
      return;
    }
    const intervals = collected;
    collected = [];
    localSavePromise = (async () => {
      try {
        await enqueueStudentProgress(user.uid, lecture.id, intervals, media.currentTime || 0);
        lastPositionSave = Date.now();
        if (intervals.length) {
          setSyncMessage(navigator.onLine ? 'Saving listening progress…' : 'Offline: listening segments are saved on this device and will sync when you reconnect.', 'pending');
        }
        await syncPending(forceSync);
      } catch (error) {
        collected = mergeLocalIntervals([...intervals, ...collected]);
        status.textContent = error.message || 'Listening progress could not be saved locally.';
        status.classList.add('is-error');
        setSyncMessage('Progress is not safely stored on this device. Keep this page open and reconnect before leaving.', 'error');
      }
    })();
    try { await localSavePromise; } finally { localSavePromise = null; }
  }

  async function syncPending(force = false) {
    if (syncInFlight) return;
    if (isLectureComplete()) {
      try {
        await removePendingStudentProgress(user.uid, lecture.id);
        pending = null;
        collected = [];
      } catch (error) {
        setSyncMessage(error.message || 'Completed progress could not be cleared locally.', 'error');
      }
      return;
    }
    if (!navigator.onLine) {
      setSyncMessage('Offline: progress is queued on this device and will sync when you reconnect.', 'pending');
      return;
    }
    if (!force && Date.now() - lastProgressSyncAt < PROGRESS_SYNC_INTERVAL_MS) return;
    lastProgressSyncAt = Date.now();
    syncInFlight = true;
    try {
      pending = await getPendingStudentProgress(user.uid, lecture.id);
      if (!pending?.intervals?.length) {
        setSyncMessage('Listening progress is synced.');
        return;
      }
      const batches = splitProgressIntervals(pending.intervals);
      let latestProgress = null;
      for (let index = 0; index < batches.length; index += 1) {
        const response = await submitStudentProgress(
          lecture.id,
          batches[index],
          index === batches.length - 1 ? pending.lastPositionSeconds : undefined,
        );
        latestProgress = response.progress;
        if (latestProgress.uniqueSeconds >= latestProgress.durationSeconds) break;
      }
      await removePendingStudentProgress(user.uid, lecture.id);
      pending = null;
      if (latestProgress) {
        confirmedPercent = latestProgress.engagementPercent;
        confirmedUniqueSeconds = latestProgress.uniqueSeconds;
        lecture.progress.uniqueSeconds = latestProgress.uniqueSeconds;
        lecture.progress.engagementPercent = latestProgress.engagementPercent;
        lecture.progress.started = true;
        drawProgress();
      }
      setSyncMessage('Listening progress is synced.');
    } catch (error) {
      setSyncMessage(`${error.message || 'Progress sync failed.'} It is queued to retry.`, 'error');
    } finally {
      syncInFlight = false;
    }
  }

  async function loadLocalProgress() {
    try {
      pending = await getPendingStudentProgress(user.uid, lecture.id);
      const pendingPosition = Number(pending?.lastPositionSeconds);
      const serverPosition = Number(lecture.progress.lastPositionSeconds);
      restorePosition = Number.isFinite(pendingPosition) && pendingPosition > 0
        ? pendingPosition
        : Number.isFinite(serverPosition) && serverPosition > 0 ? serverPosition : 0;
      applyResumePosition();
      const unsynced = pendingStudentSeconds(pending);
      if (unsynced > 0) {
        setSyncMessage(`${durationLabel(unsynced)} of listening is waiting to sync.`, 'pending');
        void syncPending(true);
      } else {
        setSyncMessage('Listening progress is synced.');
      }
    } catch (error) {
      restorePosition = Number(lecture.progress.lastPositionSeconds) || 0;
      applyResumePosition();
      setSyncMessage(`${error.message} Offline recovery may not be available.`, 'error');
    }
  }

  function applyResumePosition() {
    if (!metadataLoaded || !Number.isFinite(restorePosition) || restorePosition <= 0
      || restorePosition >= media.duration) return;
    media.currentTime = restorePosition;
    status.textContent = `Resumed near ${timeLabel(restorePosition)}. Only newly listened audio counts toward your confirmed progress.`;
    restorePosition = 0;
  }

  function resetPlaybackBaseline() {
    previousPosition = media.currentTime;
    previousClock = performance.now();
  }

  function setPlayButtonState(isPlaying) {
    const text = isPlaying ? 'Ⅱ' : '▶';
    const label = isPlaying ? 'Pause lecture audio' : 'Play lecture audio';
    play.textContent = text;
    dockPlay.textContent = text;
    play.setAttribute('aria-label', label);
    dockPlay.setAttribute('aria-label', label);
  }

  function setOfflineAudioStatus(message, kind = '') {
    offlineAudioStatus.textContent = message;
    offlineAudioStatus.className = `student-audio__download${kind ? ` is-${kind}` : ''}`;
  }

  async function useCachedAudio({ resumePlayback = false } = {}) {
    if (activeAudioSource === 'cached') return true;
    const copy = cachedAudioBlob
      ? { blob: cachedAudioBlob }
      : await getStudentAudioCopy(user.uid, lecture.id, audioCacheVersion);
    if (!copy?.blob) return false;
    cachedAudioBlob = copy.blob;

    const resumeAt = Number(media.currentTime) || Number(restorePosition) || 0;
    const shouldResume = resumePlayback || !media.paused;
    changingAudioSource = true;
    if (!media.paused) media.pause();
    await flushCollected();
    const objectUrl = URL.createObjectURL(cachedAudioBlob);
    const previousObjectUrl = cachedAudioObjectUrl;
    const previousSource = activeAudioSource;
    activeAudioSource = 'cached';

    try {
      await new Promise((resolve, reject) => {
        let timeout;
        const cleanup = () => {
          window.clearTimeout(timeout);
          media.removeEventListener('loadedmetadata', onLoaded);
          media.removeEventListener('error', onError);
        };
        const onLoaded = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error('The saved audio copy could not be opened.'));
        };
        media.addEventListener('loadedmetadata', onLoaded);
        media.addEventListener('error', onError);
        timeout = window.setTimeout(() => {
          cleanup();
          reject(new Error('The saved audio copy took too long to open.'));
        }, 30000);
        media.src = objectUrl;
        media.load();
      });
      cachedAudioObjectUrl = objectUrl;
      if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
      if (resumeAt > 0) media.currentTime = Math.min(resumeAt, media.duration || resumeAt);
    } catch (error) {
      activeAudioSource = previousSource;
      changingAudioSource = true;
      URL.revokeObjectURL(objectUrl);
      if (resumeAt > 0) {
        media.addEventListener('loadedmetadata', () => {
          media.currentTime = Math.min(resumeAt, media.duration || resumeAt);
        }, { once: true });
      }
      media.src = streamAudioUrl;
      media.load();
      changingAudioSource = false;
      throw error;
    }
    changingAudioSource = false;
    setOfflineAudioStatus('Audio is saved on this device for offline playback.', 'success');
    if (shouldResume) await media.play();
    return true;
  }

  async function useStreamingAudio({ resumePlayback = false } = {}) {
    if (activeAudioSource === 'stream') return true;
    if (!navigator.onLine) return false;
    const resumeAt = Number(media.currentTime) || 0;
    const shouldResume = resumePlayback || !media.paused;
    let downloadUrl = streamAudioUrl;
    if (Date.now() >= mediaExpiries.audio - 15000) {
      const refreshed = await getStudentMediaUrl(lecture.id, 'audio');
      mediaExpiries.audio = Date.parse(refreshed.expiresAt);
      streamAudioUrl = refreshed.url;
      downloadUrl = refreshed.url;
    }

    changingAudioSource = true;
    if (!media.paused) media.pause();
    await flushCollected();
    const previousObjectUrl = cachedAudioObjectUrl;
    activeAudioSource = 'stream';
    try {
      await new Promise((resolve, reject) => {
        let timeout;
        const cleanup = () => {
          window.clearTimeout(timeout);
          media.removeEventListener('loadedmetadata', onLoaded);
          media.removeEventListener('error', onError);
        };
        const onLoaded = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error('The streaming audio could not be restored.'));
        };
        media.addEventListener('loadedmetadata', onLoaded);
        media.addEventListener('error', onError);
        timeout = window.setTimeout(() => {
          cleanup();
          reject(new Error('The streaming audio is taking too long to respond.'));
        }, 30000);
        media.src = downloadUrl;
        media.load();
      });
    } catch (error) {
      activeAudioSource = 'cached';
      changingAudioSource = true;
      if (previousObjectUrl) {
        media.src = previousObjectUrl;
        media.load();
      }
      changingAudioSource = false;
      throw error;
    }
    cachedAudioObjectUrl = null;
    if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
    if (resumeAt > 0) media.currentTime = Math.min(resumeAt, media.duration || resumeAt);
    changingAudioSource = false;
    setOfflineAudioStatus('Using the streaming audio. An offline copy remains saved on this device.', 'success');
    if (shouldResume) await media.play();
    return true;
  }

  async function downloadAudioForOffline() {
    if (!streamAudioUrl) {
      setOfflineAudioStatus('There is no audio file to save for offline playback.', 'error');
      return;
    }
    if (audioDownloadPromise) return audioDownloadPromise;
    audioDownloadPromise = (async () => {
      const cached = await getStudentAudioCopy(user.uid, lecture.id, audioCacheVersion);
      if (cached?.blob) {
        cachedAudioBlob = cached.blob;
        setOfflineAudioStatus('Audio is saved on this device for offline playback.', 'success');
        if (media.paused && activeAudioSource === 'stream') {
          await useCachedAudio();
        }
        return;
      }
      if (!navigator.onLine) {
        setOfflineAudioStatus('Connect to the internet once to save audio for offline playback.', 'pending');
        return;
      }
      const expectedBytes = Number(lecture.audio?.bytes) || 0;
      const storage = navigator.storage;
      if (expectedBytes > 0 && storage?.estimate) {
        const estimate = await storage.estimate();
        const freeBytes = Number(estimate.quota) - Number(estimate.usage || 0);
        if (Number.isFinite(freeBytes) && freeBytes < expectedBytes * 1.1) {
          setOfflineAudioStatus('There may not be enough free device storage for this audio. Streaming is still available.', 'error');
          return;
        }
      }
      setOfflineAudioStatus('Downloading an offline copy in the background. Playback and listening tracking continue.', 'pending');
      let downloadUrl = streamAudioUrl;
      if (Date.now() >= mediaExpiries.audio - 15000) {
        const refreshed = await getStudentMediaUrl(lecture.id, 'audio');
        mediaExpiries.audio = Date.parse(refreshed.expiresAt);
        streamAudioUrl = refreshed.url;
        downloadUrl = refreshed.url;
      }
      const response = await fetch(downloadUrl, { cache: 'no-store', priority: 'low' });
      if (!response.ok || response.type === 'opaque') {
        throw new Error('The audio host did not allow an offline copy to be saved.');
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error('The downloaded audio file was empty.');
      await saveStudentAudioCopy(user.uid, lecture.id, audioCacheVersion, blob);
      cachedAudioBlob = blob;
      setOfflineAudioStatus('Audio is saved on this device for offline playback.', 'success');
      if (media.paused && activeAudioSource === 'stream') {
        await useCachedAudio();
      }
    })();
    try {
      await audioDownloadPromise;
    } catch (error) {
      const reason = error.name === 'QuotaExceededError'
        ? 'Device storage is full; streaming is still available.'
        : 'The offline copy could not be saved; streaming is still available.';
      setOfflineAudioStatus(`${reason} Reopen this lecture while online to retry.`, 'error');
    } finally {
      audioDownloadPromise = null;
    }
  }

  async function refreshAudioLink() {
    if (audioRecoveryPromise) return audioRecoveryPromise;
    if (!navigator.onLine) throw new Error('You’re offline. Reconnect, then tap play to reload the audio.');
    const resumeAt = Number(media.currentTime) || 0;
    audioRecoveryPromise = new Promise((resolve, reject) => {
      let timeout;
      const cleanup = () => {
        window.clearTimeout(timeout);
        media.removeEventListener('loadedmetadata', onLoaded);
        media.removeEventListener('error', onError);
      };
      const onLoaded = () => {
        cleanup();
        if (resumeAt > 0) media.currentTime = Math.min(resumeAt, media.duration || resumeAt);
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('The audio stream could not be restored. Check your connection and retry.'));
      };
      media.addEventListener('loadedmetadata', onLoaded);
      media.addEventListener('error', onError);
      timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error('The audio stream is taking too long to respond. Check your connection and retry.'));
      }, 30000);
      getStudentMediaUrl(lecture.id, 'audio').then((response) => {
        mediaExpiries.audio = Date.parse(response.expiresAt);
        streamAudioUrl = response.url;
        if (activeAudioSource === 'stream') {
          media.src = response.url;
          media.load();
        }
      }).catch((error) => {
        cleanup();
        reject(error);
      });
    });
    try {
      await audioRecoveryPromise;
      audioRecoveryAttempted = true;
      status.textContent = 'Audio is ready. Tap play to continue from where you stopped.';
      status.classList.remove('is-error');
    } finally {
      audioRecoveryPromise = null;
    }
  }

  async function toggleAudioPlayback() {
    if (!media.paused) {
      media.pause();
      return;
    }
    if (!navigator.onLine && activeAudioSource !== 'cached') {
      try {
        if (await useCachedAudio()) {
          await media.play();
          return;
        }
      } catch (error) {
        status.textContent = error.message || 'The saved audio copy could not be opened.';
      }
      status.textContent = 'You’re offline. Reconnect to stream the lecture audio.';
      status.classList.add('is-error');
      return;
    }
    if (activeAudioSource === 'stream' && Date.now() >= mediaExpiries.audio - 15000) {
      try {
        await refreshAudioLink();
      } catch (error) {
        status.textContent = error.message || 'The audio link could not be refreshed. Check your connection and retry.';
        status.classList.add('is-error');
      }
      return;
    }
    try {
      await media.play();
    } catch (error) {
      status.textContent = error.name === 'NotAllowedError'
        ? 'Your browser blocked audio playback. Tap play again or check your browser audio settings.'
        : error.name === 'NotSupportedError'
          ? 'This browser cannot play the lecture audio format. Try another browser or device.'
          : !navigator.onLine
            ? 'Your connection dropped. Reconnect, then tap play to continue from your saved position.'
            : 'Audio could not start. Check your connection and tap play to retry.';
      status.classList.add('is-error');
    }
  }

  media.addEventListener('loadedmetadata', () => {
    metadataLoaded = true;
    totalTime.textContent = timeLabel(media.duration);
    seek.max = String(Math.max(1, media.duration));
    dockSeek.max = String(Math.max(1, media.duration));
    seek.disabled = false;
    dockSeek.disabled = false;
    skipBack.disabled = false;
    skipForward.disabled = false;
    applyResumePosition();
  });
  media.addEventListener('timeupdate', () => {
    currentTime.textContent = timeLabel(media.currentTime);
    if (Number.isFinite(media.duration) && media.duration > 0) {
      seek.value = String(media.currentTime);
      dockSeek.value = String(media.currentTime);
      audioDock.querySelector('.student-audio-dock__time').textContent = `${timeLabel(media.currentTime)} / ${timeLabel(media.duration)}`;
    }
    if (tracking && !media.paused && !media.seeking && !isSeeking && Number.isFinite(media.currentTime)) {
      const now = performance.now();
      const delta = media.currentTime - previousPosition;
      const elapsed = Math.max(0, (now - previousClock) / 1000);
      const plausible = delta > 0 && delta <= Math.min(3, elapsed * media.playbackRate + 0.65);
      if (plausible) addCollectedInterval(previousPosition, media.currentTime);
      previousPosition = media.currentTime;
      previousClock = now;
      if (Date.now() - lastPositionSave >= 7000) void flushCollected();
    }
  });
  media.addEventListener('playing', () => {
    tracking = !isLectureComplete();
    status.textContent = isLectureComplete()
      ? 'Topic complete. You can replay the audio; progress tracking has stopped.'
      : 'Playing. Unique listened sections are being saved.';
    status.classList.remove('is-error');
    audioRecoveryAttempted = false;
    setPlayButtonState(true);
    resetPlaybackBaseline();
  });
  media.addEventListener('waiting', () => {
    tracking = false;
    previousPosition = null;
    previousClock = null;
    status.textContent = navigator.onLine
      ? 'The connection is slow. Audio is buffering and progress tracking will resume with playback.'
      : 'Connection lost. Audio will resume buffering when you reconnect.';
    void flushCollected();
  });
  media.addEventListener('stalled', () => {
    if (!media.paused) status.textContent = navigator.onLine
      ? 'The connection is slow. Waiting for the audio stream to continue…'
      : 'Connection lost. Reconnect to continue the audio stream.';
  });
  media.addEventListener('pause', () => {
    tracking = false;
    previousPosition = null;
    previousClock = null;
    setPlayButtonState(false);
    if (!media.ended && !media.error && !changingAudioSource) {
      status.textContent = isLectureComplete()
        ? 'Topic complete. You can replay the audio; progress tracking has stopped.'
        : 'Paused. Listening progress is saved; resume whenever you’re ready.';
      void flushCollected();
      if (!cachedAudioBlob) void downloadAudioForOffline();
    }
  });
  media.addEventListener('seeking', () => {
    tracking = false;
    isSeeking = true;
    previousPosition = null;
    previousClock = null;
  });
  media.addEventListener('seeked', () => {
    isSeeking = false;
    if (!media.paused) {
      tracking = !isLectureComplete();
      resetPlaybackBaseline();
    }
  });
  media.addEventListener('ended', () => {
    tracking = false;
    setPlayButtonState(false);
    status.textContent = isLectureComplete()
      ? 'Topic complete. Further playback will not be tracked.'
      : 'Recording finished. Your unique listening progress is up to date.';
    void flushCollected();
  });
  media.addEventListener('error', async () => {
    if (changingAudioSource) return;
    const shouldResume = tracking || !media.paused;
    tracking = false;
    setPlayButtonState(false);
    void flushCollected();
    if (activeAudioSource === 'stream' && cachedAudioBlob
      && (!navigator.onLine || media.error?.code === 2)) {
      try {
        if (await useCachedAudio({ resumePlayback: shouldResume })) return;
      } catch (error) {
        status.textContent = error.message || 'The saved audio copy could not be opened.';
      }
    }
    if (activeAudioSource === 'cached') {
      if (navigator.onLine) {
        try {
          if (await useStreamingAudio({ resumePlayback: shouldResume })) return;
        } catch (error) {
          status.textContent = error.message || 'The streaming audio could not be restored.';
        }
      }
      status.textContent = 'The saved audio copy could not be played. Reconnect and retry the stream.';
      status.classList.add('is-error');
      return;
    }
    if (!navigator.onLine) {
      status.textContent = isLectureComplete()
        ? 'Topic complete. Reconnect if you want to replay the recording.'
        : 'You’re offline. Listening progress is saved on this device; reconnect to resume audio.';
      status.classList.add('is-error');
      return;
    }
    if (audioRecoveryPromise) return;
    if (!audioRecoveryAttempted) {
      audioRecoveryAttempted = true;
      status.textContent = 'Restoring the audio stream…';
      status.classList.remove('is-error');
      try {
        await refreshAudioLink();
        return;
      } catch (error) {
        status.textContent = error.message || 'The audio stream could not be restored. Check your connection and retry.';
      }
    }
    status.textContent = media.error?.code === 3
      ? 'The audio file could not be decoded by this browser. Try another browser or device.'
      : media.error?.code === 4
        ? 'This browser cannot play the lecture audio format. Try another browser or device.'
        : 'The audio stream was interrupted. Check your connection and tap play to retry.';
    status.classList.add('is-error');
  });
  play.addEventListener('click', toggleAudioPlayback);
  dockPlay.addEventListener('click', toggleAudioPlayback);
  seek.addEventListener('input', () => {
    if (!media.duration) return;
    isSeeking = true;
    tracking = false;
    media.currentTime = Number(seek.value);
  });
  seek.addEventListener('change', () => {
    isSeeking = false;
    resetPlaybackBaseline();
  });
  dockSeek.addEventListener('input', () => {
    if (!media.duration) return;
    isSeeking = true;
    tracking = false;
    media.currentTime = Number(dockSeek.value);
  });
  dockSeek.addEventListener('change', () => {
    isSeeking = false;
    resetPlaybackBaseline();
  });
  skipBack.addEventListener('click', () => {
    if (Number.isFinite(media.duration)) media.currentTime = Math.max(0, media.currentTime - 10);
  });
  skipForward.addEventListener('click', () => {
    if (Number.isFinite(media.duration)) media.currentTime = Math.min(media.duration, media.currentTime + 10);
  });
  speed.addEventListener('click', () => {
    const currentIndex = playbackRates.indexOf(media.playbackRate);
    const nextRate = playbackRates[(currentIndex + 1) % playbackRates.length];
    media.playbackRate = nextRate;
    speed.textContent = `${nextRate}×`;
    speed.setAttribute('aria-label', `Playback speed ${nextRate} times`);
  });
  volume.addEventListener('input', () => { media.volume = Number(volume.value); });
  attendanceButton.addEventListener('click', async () => {
    attendanceButton.disabled = true;
    attendanceButton.textContent = 'Saving attendance…';
    try {
      const response = await submitStudentAttendance(lecture.id);
      lecture.attendance.recorded = true;
      lecture.attendance.submittedAt = response.submittedAt;
      lecture.attendance.engagementPercent = confirmedPercent;
      updateAttendance();
      if (syncStatus.textContent === 'Listening progress is synced.') {
        setSyncMessage(syncStatus.textContent);
      }
      eligibilityMessage.textContent = `Success! Attendance was recorded at ${dateLabel(response.submittedAt, true)}.`;
      eligibilityMessage.classList.add('is-success');
    } catch (error) {
      updateAttendance();
      eligibilityMessage.textContent = error.message || 'Attendance could not be saved. Try again.';
      eligibilityMessage.classList.add('is-error');
    }
  });

  function refreshAttendanceWindow() {
    const opens = new Date(lecture.attendanceStartsAt).getTime();
    const closes = new Date(lecture.attendanceClosesAt).getTime();
    lecture.attendanceOpen = Number.isFinite(opens) && Number.isFinite(closes)
      && Date.now() >= opens && Date.now() < closes;
    updateAttendance();
  }

  let audioPanelVisible = true;
  const updateAudioDockVisibility = () => {
    const showDock = !audioPanelVisible && !document.fullscreenElement;
    audioDock.hidden = !showDock;
    document.body.classList.toggle('has-student-audio-dock', showDock);
  };
  let audioDockObserver;
  const updateAudioPanelVisibility = () => {
    const bounds = audioCard.getBoundingClientRect();
    audioPanelVisible = bounds.bottom > 0 && bounds.top < window.innerHeight;
    updateAudioDockVisibility();
  };
  if ('IntersectionObserver' in window) {
    audioDockObserver = new IntersectionObserver(([entry]) => {
      audioPanelVisible = entry.isIntersecting && entry.intersectionRatio >= 0.25;
      updateAudioDockVisibility();
    }, { threshold: [0, 0.25] });
    audioDockObserver.observe(audioCard);
  } else {
    window.addEventListener('scroll', updateAudioPanelVisibility, { passive: true });
    window.addEventListener('resize', updateAudioPanelVisibility);
  }
  document.body.append(audioDock);
  document.addEventListener('fullscreenchange', updateAudioDockVisibility);
  window.addEventListener('online', () => {
    setSyncMessage('Connection restored. Syncing listening progress…', 'pending');
    void syncPending(true);
    if (media.error && activeAudioSource === 'stream') {
      void refreshAudioLink().catch((error) => {
        status.textContent = error.message || 'Connection restored, but the audio still needs a retry.';
        status.classList.add('is-error');
      });
    }
    if (!cachedAudioBlob) void downloadAudioForOffline();
  });
  window.addEventListener('offline', async () => {
    setSyncMessage('Offline: listening progress will sync when you reconnect.', 'pending');
    if (activeAudioSource !== 'stream') return;
    const shouldResume = tracking || !media.paused;
    try {
      if (await useCachedAudio({ resumePlayback: shouldResume })) {
        status.textContent = isLectureComplete()
          ? 'Topic complete. Replays will not change your saved progress.'
          : shouldResume
            ? 'Continuing from the saved offline audio. Listening progress is still being recorded.'
            : 'Saved offline audio is ready. Listening progress will be recorded when you play.';
      } else {
        setOfflineAudioStatus('The offline audio copy is not ready yet. Reconnect to finish saving it.', 'pending');
      }
    } catch (error) {
      setOfflineAudioStatus(error.message || 'The saved audio copy could not be opened.', 'error');
    }
  });
  window.addEventListener('pagehide', () => {
    void flushCollected({ forceSync: true }).then(() => syncPending(true));
  });
  syncTimer = window.setInterval(() => { void flushCollected(); }, 12000);
  attendanceTimer = window.setInterval(refreshAttendanceWindow, 30000);
  window.addEventListener('pagehide', () => {
    window.clearInterval(syncTimer);
    window.clearInterval(attendanceTimer);
    audioDockObserver?.disconnect();
    audioDock.remove();
    document.body.classList.remove('has-student-audio-dock');
    if (cachedAudioObjectUrl) URL.revokeObjectURL(cachedAudioObjectUrl);
    document.removeEventListener('fullscreenchange', updateAudioDockVisibility);
    window.removeEventListener('scroll', updateAudioPanelVisibility);
    window.removeEventListener('resize', updateAudioPanelVisibility);
  }, { once: true });

  drawProgress();
  void loadLocalProgress();
  app.replaceChildren(page);
  updateAudioPanelVisibility();
  void downloadAudioForOffline();
}

function durationLabel(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return '0 seconds';
  const rounded = Math.round(value);
  const minutes = Math.floor(rounded / 60);
  const remainder = rounded % 60;
  return minutes ? `${minutes} min${remainder ? ` ${remainder} sec` : ''}` : `${remainder} sec`;
}

function createSlideViewer(slides) {
  if (!slides?.url) return el('div', 'student-empty', 'Slides are not available for this lecture.');
  const format = String(slides.format || '').toLowerCase();
  if (format !== 'pdf') {
    const fallback = el('div', 'student-slide-fallback');
    fallback.append(el('span', 'student-slide-fallback__format', format.toUpperCase() || 'PPT'));
    const details = el('div');
    details.append(
      el('strong', '', slides.originalFilename || 'Presentation slides'),
      el('p', '', 'PowerPoint files are not consistently previewed by browsers. Download the presentation to view it with a compatible app; ask your lecturer for a PDF if needed.'),
    );
    const link = el('a', 'student-button student-button--secondary', 'Download slides');
    link.href = slides.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    attachFreshMediaLink(link, new URLSearchParams(location.search).get('lectureId'), 'slides', 'Download slides');
    details.append(link);
    fallback.append(details);
    return fallback;
  }

  const viewer = el('div', 'student-slide-viewer');
  const toolbar = el('div', 'student-slide-toolbar');
  const pageControls = el('div', 'student-slide-toolbar__group');
  const previous = el('button', 'student-slide-control', '‹');
  previous.type = 'button';
  previous.setAttribute('aria-label', 'Previous slide');
  previous.disabled = true;
  const label = el('span', 'student-slide-label', 'Loading PDF…');
  label.setAttribute('aria-live', 'polite');
  const next = el('button', 'student-slide-control', '›');
  next.type = 'button';
  next.setAttribute('aria-label', 'Next slide');
  next.disabled = true;
  pageControls.append(previous, label, next);
  const zoomControls = el('div', 'student-slide-toolbar__group');
  const zoomOut = el('button', 'student-slide-control', '−');
  zoomOut.type = 'button';
  zoomOut.setAttribute('aria-label', 'Zoom out');
  zoomOut.disabled = true;
  const zoomLabel = el('span', 'student-slide-zoom', '100%');
  const zoomIn = el('button', 'student-slide-control', '+');
  zoomIn.type = 'button';
  zoomIn.setAttribute('aria-label', 'Zoom in');
  zoomIn.disabled = true;
  const fullscreen = el('button', 'student-slide-control', '⛶');
  fullscreen.type = 'button';
  fullscreen.setAttribute('aria-label', 'View slides fullscreen');
  zoomControls.append(zoomOut, zoomLabel, zoomIn, fullscreen);
  toolbar.append(pageControls, zoomControls);
  const canvasWrap = el('div', 'student-slide-canvas-wrap');
  const canvas = el('canvas', 'student-slide-canvas');
  canvas.setAttribute('aria-label', 'Lecture presentation slide');
  const status = el('p', 'student-slide-status', 'Preparing PDF viewer…');
  status.setAttribute('role', 'status');
  const retry = el('button', 'student-button student-button--secondary student-slide-retry', 'Retry slides');
  retry.type = 'button';
  retry.hidden = true;
  canvasWrap.append(canvas, status, retry);
  viewer.append(toolbar, canvasWrap);
  const controls = { viewer, canvas, canvasWrap, status, label, previous, next, zoomOut, zoomIn, zoomLabel, fullscreen, retry };
  retry.addEventListener('click', async () => {
    retry.disabled = true;
    status.hidden = false;
    status.textContent = 'Refreshing the secure slide link…';
    try {
      const response = await getStudentMediaUrl(lecture.id, 'slides');
      viewer.replaceWith(createSlideViewer({ ...slides, url: response.url }));
    } catch (error) {
      status.textContent = error.message || 'Slides could not be refreshed. Check your connection and retry.';
    } finally {
      retry.disabled = false;
    }
  });
  void renderPdf(slides.url, controls);
  return viewer;
}

async function renderPdf(source, controls) {
  const { viewer, canvas, canvasWrap, status, label, previous, next, zoomOut, zoomIn, zoomLabel, fullscreen, retry } = controls;
  retry.hidden = true;
  status.hidden = false;
  status.classList.remove('is-error');
  status.textContent = 'Loading slides…';
  try {
    const { getDocument, GlobalWorkerOptions } = await import('/vendor/pdfjs/pdf.mjs');
    GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.mjs';
    const loadingTask = getDocument({
      url: source,
      disableRange: false,
      disableStream: true,
      disableAutoFetch: true,
      rangeChunkSize: 64 * 1024,
    });
    loadingTask.onProgress = ({ loaded, total }) => {
      if (total) status.textContent = `Loading slides… ${Math.min(100, Math.round(loaded / total * 100))}%`;
    };
    const pdf = await loadingTask.promise;
    let pageNumber = 1;
    let zoom = 1;
    let rendering = false;
    let updatePending = false;

    const update = async () => {
      if (rendering) {
        updatePending = true;
        return;
      }
      rendering = true;
      updatePending = false;
      previous.disabled = true;
      next.disabled = true;
      zoomOut.disabled = true;
      zoomIn.disabled = true;
      try {
        const page = await pdf.getPage(pageNumber);
        const base = page.getViewport({ scale: 1 });
        const widthFit = (canvasWrap.clientWidth - 30) / base.width;
        const fit = document.fullscreenElement === viewer
          ? Math.max(0.35, Math.min(widthFit, (canvasWrap.clientHeight - 30) / base.height))
          : Math.max(0.35, widthFit);
        const viewport = page.getViewport({ scale: fit * zoom });
        const ratio = Math.max(.5, Math.min(
          window.devicePixelRatio || 1,
          2,
          4096 / Math.max(viewport.width, viewport.height),
        ));
        canvas.width = Math.floor(viewport.width * ratio);
        canvas.height = Math.floor(viewport.height * ratio);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        const renderTask = page.render({
          canvasContext: canvas.getContext('2d'),
          viewport,
          transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0],
        });
        await renderTask.promise;
        label.textContent = `Page ${pageNumber} of ${pdf.numPages}`;
        zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
        viewer.classList.toggle('student-slide-viewer--zoomed', zoom > 1);
        status.hidden = true;
      } catch (error) {
        if (error?.name !== 'RenderingCancelledException') {
          console.error('Student PDF page render failed.', error);
          status.hidden = false;
          status.classList.add('is-error');
          status.textContent = navigator.onLine
            ? 'This slide could not be loaded. Check your connection and retry.'
            : 'Slides need an internet connection. Reconnect and retry this page.';
          retry.hidden = false;
          label.textContent = 'Slide unavailable';
        }
      } finally {
        rendering = false;
        previous.disabled = pageNumber <= 1 || !pdf.numPages;
        next.disabled = pageNumber >= pdf.numPages || !pdf.numPages;
        zoomOut.disabled = zoom <= .75 || !pdf.numPages;
        zoomIn.disabled = zoom >= 3 || !pdf.numPages;
        if (updatePending) void update();
      }
    };
    previous.addEventListener('click', () => { pageNumber = Math.max(1, pageNumber - 1); status.hidden = false; void update(); });
    next.addEventListener('click', () => { pageNumber = Math.min(pdf.numPages, pageNumber + 1); status.hidden = false; void update(); });
    zoomOut.addEventListener('click', () => { zoom = Math.max(.75, zoom - .25); status.hidden = false; void update(); });
    zoomIn.addEventListener('click', () => { zoom = Math.min(3, zoom + .25); status.hidden = false; void update(); });
    fullscreen.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement === viewer) await document.exitFullscreen();
        else await viewer.requestFullscreen();
      } catch {
        status.hidden = false;
        status.textContent = 'Fullscreen is not available in this browser.';
      }
    });
    viewer.addEventListener('fullscreenchange', () => { status.hidden = false; void update(); });
    let swipeStart = null;
    canvasWrap.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch' && event.isPrimary) {
        swipeStart = { x: event.clientX, y: event.clientY };
      }
    });
    canvasWrap.addEventListener('pointerup', (event) => {
      if (!swipeStart) return;
      const deltaX = event.clientX - swipeStart.x;
      const deltaY = event.clientY - swipeStart.y;
      swipeStart = null;
      if (canvasWrap.scrollWidth > canvasWrap.clientWidth + 4) return;
      if (Math.abs(deltaX) < 48 || Math.abs(deltaX) < Math.abs(deltaY) * 1.2) return;
      if (deltaX < 0 && pageNumber < pdf.numPages) next.click();
      else if (deltaX > 0 && pageNumber > 1) previous.click();
    });
    canvasWrap.addEventListener('pointercancel', () => { swipeStart = null; });
    let resizeTimer;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => { status.hidden = false; void update(); }, 150);
    });
    status.textContent = 'Rendering first page…';
    await update();
  } catch (error) {
    console.error('Student PDF preview failed.', error);
    status.hidden = false;
    status.classList.add('is-error');
    status.textContent = navigator.onLine
      ? 'The PDF preview could not be loaded. Check your connection, then retry or open the PDF.'
      : 'Slides need an internet connection. Reconnect, then retry or open the PDF.';
    label.textContent = 'PDF preview unavailable';
    previous.disabled = true;
    next.disabled = true;
    zoomOut.disabled = true;
    zoomIn.disabled = true;
    retry.hidden = false;
  }
}
