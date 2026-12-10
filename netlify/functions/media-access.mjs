import { db, requireIdentity } from './_shared/firebase.mjs';
import { createPrivateMediaUrl } from './_shared/cloudinary.mjs';
import { COURSE_ID, effectiveStatus } from './_shared/domain.mjs';
import { mediaUrlExpiryMs } from './_shared/media.mjs';
import { endpoint, HttpError, json, readJson, requireId } from './_shared/http.mjs';

async function handler(request) {
  const identity = await requireIdentity(request, ['lecturer', 'student']);
  const input = await readJson(request);
  const lectureId = requireId(input.lectureId, 'Lecture ID');
  const kind = input.kind;
  if (!['audio', 'slides', 'video'].includes(kind)) {
    throw new HttpError(400, 'invalid_input', 'Choose a valid lecture media type.');
  }
  const snapshot = await db.collection('lectures').doc(lectureId).get();
  if (!snapshot.exists || snapshot.data().courseId !== COURSE_ID) {
    throw new HttpError(404, 'not_found', 'Lecture not found.');
  }
  const lecture = snapshot.data();
  const now = Date.now();
  const isLecturer = identity.profile.role === 'lecturer';
  if (!isLecturer && (effectiveStatus(lecture, now) !== 'published'
    || now < lecture.availableFrom.toMillis() || now >= lecture.availableUntil.toMillis())) {
    throw new HttpError(403, 'lecture_unavailable', 'This lecture is not available now.');
  }
  const asset = lecture[kind];
  if (!asset) throw new HttpError(404, 'media_not_found', 'This lecture has no file of that type.');
  const limit = mediaUrlExpiryMs(isLecturer, now, lecture.availableUntil.toMillis());
  const expiresAt = Math.floor(limit / 1000);
  return json({ url: createPrivateMediaUrl(asset, expiresAt), expiresAt: new Date(expiresAt * 1000).toISOString() });
}

export default endpoint(handler, ['POST']);
