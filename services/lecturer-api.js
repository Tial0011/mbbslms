import { request } from './api-client.js';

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
