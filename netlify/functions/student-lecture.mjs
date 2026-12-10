import { db, requireIdentity } from './_shared/firebase.mjs';
import { createPrivateMediaUrl } from './_shared/cloudinary.mjs';
import { COURSE_ID, effectiveStatus } from './_shared/domain.mjs';
import { endpoint, HttpError, json } from './_shared/http.mjs';

async function handler(request) {
  await requireIdentity(request, ['student']);
  const lectureId = new URL(request.url).searchParams.get('lectureId');
  if (!lectureId) throw new HttpError(400, 'invalid_input', 'A lecture ID is required.');
  const snapshot = await db.collection('lectures').doc(lectureId).get();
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
  return json({
    lecture: {
      id: snapshot.id,
      title: lecture.title,
      topic: lecture.topic,
      description: lecture.description,
      minEngagementPercent: lecture.minEngagementPercent,
      audio: media.audio,
      slides: media.slides,
      video: media.video || null,
      expiresAt: new Date(expiresAt * 1000).toISOString(),
    },
  });
}

export default endpoint(handler, ['GET']);
