export const COURSE_ID = 'phs-physiology';

export function effectiveStatus(lecture, now = Date.now()) {
  if (!lecture.publishedAt) return 'draft';
  const start = toMillis(lecture.availableFrom);
  const end = toMillis(lecture.availableUntil);
  if (start === null || end === null || now < start) return 'scheduled';
  if (now >= end) return 'closed';
  return 'published';
}

function toMillis(value) {
  if (!value) return null;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.toDate === 'function') return value.toDate().getTime();
  const millis = new Date(value).getTime();
  return Number.isFinite(millis) ? millis : null;
}

export function mergeIntervals(existing, incoming, durationSeconds) {
  const values = [...existing, ...incoming].map(({ start, end }) => ({
    start: Math.max(0, Math.round(start * 1000) / 1000),
    end: Math.min(durationSeconds, Math.round(end * 1000) / 1000),
  })).sort((a, b) => a.start - b.start || a.end - b.end);

  const merged = [];
  for (const interval of values) {
    const previous = merged.at(-1);
    if (!previous || interval.start > previous.end) {
      merged.push({ ...interval });
    } else {
      previous.end = Math.max(previous.end, interval.end);
    }
  }
  return merged;
}

export function uniqueSeconds(intervals) {
  return intervals.reduce((total, interval) => total + interval.end - interval.start, 0);
}

export function countNotStartedStudents(studentIds, startedStudentIds) {
  let count = 0;
  for (const studentId of studentIds) {
    if (!startedStudentIds.has(studentId)) count += 1;
  }
  return count;
}

export function serializeTimestamp(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate().toISOString();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
