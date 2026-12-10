import { auth } from './firebase.js';

const FUNCTION_ROOT = '/.netlify/functions';

async function request(name, { method = 'GET', query = '', body } = {}) {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new Error('Your session has expired. Sign in again.');

  const response = await fetch(`${FUNCTION_ROOT}/${name}${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${await user.getIdToken()}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('The server returned an unreadable response. Please try again.');
  }
  if (!response.ok) {
    const error = new Error(payload.error?.message || 'The request could not be completed.');
    error.code = payload.error?.code || 'request_failed';
    error.status = response.status;
    throw error;
  }
  return payload;
}

export const getOverview = () => request('dashboard');
export const listLectures = () => request('lectures');
export const getLecture = (lectureId) => request('lectures', { query: `?lectureId=${encodeURIComponent(lectureId)}` });
export const createLecture = (lecture) => request('lectures', { method: 'POST', body: { action: 'create', lecture } });
export const updateLecture = (lectureId, lecture) => request('lectures', {
  method: 'PATCH',
  body: { action: 'update', lectureId, lecture },
});
export const setLecturePublication = (lectureId, action) => request('lectures', {
  method: 'PATCH',
  body: { action, lectureId },
});
export const deleteLecture = (lectureId) => request('lectures', { method: 'DELETE', body: { lectureId } });
export const getStudents = () => request('students');
export const getAttendance = (lectureId) => request('attendance', {
  query: `?lectureId=${encodeURIComponent(lectureId)}`,
});
export const getEngagement = (lectureId) => request('engagement', {
  query: `?lectureId=${encodeURIComponent(lectureId)}`,
});
export const getUploadSignature = (kind) => request('media-signature', {
  method: 'POST',
  body: { kind },
});
export const getMediaUrl = (lectureId, kind) => request('media-access', {
  method: 'POST',
  body: { lectureId, kind },
});
export const getStudentLecture = (lectureId) => request('student-lecture', {
  query: `?lectureId=${encodeURIComponent(lectureId)}`,
});
export const submitProgress = (lectureId, intervals) => request('progress', {
  method: 'POST',
  body: { lectureId, intervals },
});
export const submitAttendance = (lectureId) => request('attendance', {
  method: 'POST',
  body: { lectureId },
});
