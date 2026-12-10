import { serializeTimestamp } from './domain.mjs';

/**
 * Student-facing lecture shapes. Lists never include signed URLs: those expire
 * after a minute, so they are minted per lecture when the player opens one.
 */
function mediaSummary(asset) {
  if (!asset) return null;
  const duration = Number(asset.durationSeconds);
  return {
    format: typeof asset.format === 'string' ? asset.format : '',
    durationSeconds: Number.isFinite(duration) && duration > 0 ? duration : null,
  };
}

export function progressSummary(progress = {}) {
  const percent = Number(progress.engagementPercent);
  return {
    engagementPercent: Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0,
    uniqueSeconds: Number(progress.totalUniqueSeconds) || 0,
    thresholdMet: Boolean(progress.thresholdMetAt),
    started: Boolean(progress.startedAt),
  };
}

export function attendanceSummary(attendance) {
  const submittedAt = serializeTimestamp(attendance?.submittedAt);
  return submittedAt ? { submittedAt } : null;
}

export function serializeStudentLecture(id, lecture, progress, attendance) {
  const threshold = Number(lecture.minEngagementPercent);
  return {
    id,
    title: typeof lecture.title === 'string' ? lecture.title : 'Untitled lecture',
    topic: typeof lecture.topic === 'string' ? lecture.topic : '',
    description: typeof lecture.description === 'string' ? lecture.description : '',
    minEngagementPercent: Number.isInteger(threshold) ? threshold : 100,
    availableFrom: serializeTimestamp(lecture.availableFrom),
    availableUntil: serializeTimestamp(lecture.availableUntil),
    audio: mediaSummary(lecture.audio),
    slides: mediaSummary(lecture.slides),
    video: mediaSummary(lecture.video),
    progress: progressSummary(progress),
    attendance: attendanceSummary(attendance),
  };
}
