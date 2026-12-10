import { db, requireIdentity } from './_shared/firebase.mjs';
import { createPrivateMediaUrl } from './_shared/cloudinary.mjs';
import { COURSE_ID, effectiveStatus } from './_shared/domain.mjs';
import { endpoint, HttpError, json, requireId } from './_shared/http.mjs';
import { resolveAudioDuration } from './_shared/lectures.mjs';
import { serializeStudentLecture } from './_shared/student.mjs';

/** The student's own progress and attendance for one lecture. */
async function personalState(lectureRef, uid) {
  const [progress, attendance] = await Promise.all([
    lectureRef.collection('progress').doc(uid).get(),
    lectureRef.collection('attendance').doc(uid).get(),
  ]);
  return { progress: progress.data() || {}, attendance: attendance.data() || null };
}

/** Published lectures inside their availability window, newest first. */
async function listLectures(uid) {
  const snapshot = await db.collection('lectures').where('courseId', '==', COURSE_ID).get();
  const now = Date.now();
  const open = snapshot.docs.filter((doc) => effectiveStatus(doc.data(), now) === 'published');
  const lectures = await Promise.all(open.map(async (doc) => {
    const { progress, attendance } = await personalState(doc.ref, uid);
    return serializeStudentLecture(doc.id, doc.data(), progress, attendance);
  }));
  lectures.sort((a, b) => (b.availableFrom || '').localeCompare(a.availableFrom || ''));
  return json({ lectures, serverTime: new Date(now).toISOString() });
}

async function lectureDetail(lectureId, uid) {
  const lectureRef = db.collection('lectures').doc(lectureId);
  const snapshot = await lectureRef.get();
  if (!snapshot.exists || snapshot.data().courseId !== COURSE_ID) {
    throw new HttpError(404, 'not_found', 'Lecture not found.');
  }
  const lecture = snapshot.data();
  const now = Date.now();
  if (effectiveStatus(lecture, now) !== 'published'
    || now < lecture.availableFrom.toMillis() || now >= lecture.availableUntil.toMillis()) {
    throw new HttpError(403, 'lecture_unavailable', 'This lecture is not available now.');
  }
  const expiresAt = Math.floor(Math.min(now + 60, lecture.availableUntil.toMillis()) / 1000);
  // Old records may not have a duration yet; without it the player cannot
  // report engagement, so fill it in before answering.
  if (lecture.audio) await resolveAudioDuration(lectureRef, lecture);
  const media = {};
  for (const key of ['audio', 'slides', 'video']) {
    if (lecture[key]) {
      media[key] = {
        url: createPrivateMediaUrl(lecture[key], expiresAt),
        format: lecture[key].format,
        durationSeconds: lecture[key].durationSeconds,
      };
    }
  }
  const { progress, attendance } = await personalState(lectureRef, uid);
  return json({
    lecture: {
      ...serializeStudentLecture(snapshot.id, lecture, progress, attendance),
      audio: media.audio || null,
      slides: media.slides || null,
      video: media.video || null,
      expiresAt: new Date(expiresAt * 1000).toISOString(),
    },
  });
}

async function handler(request) {
  const identity = await requireIdentity(request, ['student']);
  const lectureId = new URL(request.url).searchParams.get('lectureId');
  // No lecture ID means "give me my lecture list".
  return lectureId
    ? lectureDetail(requireId(lectureId, 'Lecture ID'), identity.uid)
    : listLectures(identity.uid);
}

export default endpoint(handler, ['GET']);
