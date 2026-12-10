import { request } from './api-client.js';

/** The lecture list plus this student's progress on each one. */
export const listStudentLectures = () => request('student-lecture');

/** A single lecture with short-lived signed media URLs. */
export const getStudentLecture = (lectureId) => request('student-lecture', {
  query: `?lectureId=${encodeURIComponent(lectureId)}`,
});

/** Fresh signed URL for one media file (the previous one expires after a minute). */
export const getMediaUrl = (lectureId, kind) => request('media-access', {
  method: 'POST',
  body: { lectureId, kind },
});

/** Listened audio intervals in seconds, e.g. [{ start: 10, end: 40 }]. */
export const submitProgress = (lectureId, intervals) => request('progress', {
  method: 'POST',
  body: { lectureId, intervals },
});

export const submitAttendance = (lectureId) => request('attendance', {
  method: 'POST',
  body: { lectureId },
});
