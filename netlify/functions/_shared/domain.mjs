export const COURSE_ID = 'phs-physiology';

export function effectiveStatus(lecture) {
  return lecture.publishedAt ? 'published' : 'draft';
}

export function compareAttendanceByMatric(a, b) {
  const matricA = String(a.matricNumber || '').trim();
  const matricB = String(b.matricNumber || '').trim();
  if (!matricA) return matricB ? 1 : 0;
  if (!matricB) return -1;
  return matricA.localeCompare(matricB, undefined, { numeric: true, sensitivity: 'base' })
    || String(a.fullName || '').localeCompare(String(b.fullName || ''), undefined, { sensitivity: 'base' });
}

export function isAttendanceLive(lecture, now = Date.now()) {
  const start = toMillis(lecture.availableFrom);
  const end = toMillis(lecture.availableUntil);
  return start !== null && end !== null && now >= start && now < end;
}

export function engagementState(progress, attendance) {
  if (attendance) return 'attendance';
  if (!progress?.startedAt) return null;
  return progress.thresholdMetAt ? 'threshold' : 'started';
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

export function isAudioProgressComplete(uniqueSecondsValue, durationSeconds) {
  const total = Number(uniqueSecondsValue);
  const duration = Number(durationSeconds);
  return Number.isFinite(total) && Number.isFinite(duration) && duration > 0 && total >= duration;
}

export function studentProgressStatus(progress, attendanceRecorded, durationSeconds, thresholdPercent) {
  if (attendanceRecorded) return 'attendance_recorded';
  const unique = Number(progress?.uniqueSeconds || 0);
  const duration = Number(durationSeconds);
  if (duration > 0 && unique >= duration) return 'completed';
  if (duration > 0 && unique / duration * 100 >= Number(thresholdPercent)) return 'attendance_eligible';
  return progress?.started ? 'in_progress' : 'not_started';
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
