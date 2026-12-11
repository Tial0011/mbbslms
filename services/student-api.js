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

export const getStudentDashboard = () => request('student-dashboard');
export const getStudentLecture = (lectureId) => request('student-lecture', {
  query: `?lectureId=${encodeURIComponent(lectureId)}`,
});
export const getStudentMediaUrl = (lectureId, kind) => request('media-access', {
  method: 'POST',
  body: { lectureId, kind },
});
export const submitStudentProgress = (lectureId, intervals, lastPositionSeconds) => request('progress', {
  method: 'POST',
  body: { lectureId, intervals, lastPositionSeconds },
});
export const submitStudentAttendance = (lectureId) => request('attendance', {
  method: 'POST',
  body: { lectureId },
});
