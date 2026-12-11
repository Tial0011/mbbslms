import { db, requireIdentity, timestampDate } from './_shared/firebase.mjs';
import { createHash } from 'node:crypto';
import { createPrivateMediaUrl } from './_shared/cloudinary.mjs';
import { COURSE_ID, effectiveStatus, isAttendanceLive, uniqueSeconds } from './_shared/domain.mjs';
import { ensureAudioDuration } from './_shared/lectures.mjs';
import { mediaUrlExpiryMs } from './_shared/media.mjs';
import { endpoint, HttpError, json } from './_shared/http.mjs';

async function handler(request) {
  const identity = await requireIdentity(request, ['student']);
  const lectureId = new URL(request.url).searchParams.get('lectureId');
  if (!lectureId) throw new HttpError(400, 'invalid_input', 'A lecture ID is required.');
  const snapshot = await db.collection('lectures').doc(lectureId).get();
  if (!snapshot.exists || snapshot.data().courseId !== COURSE_ID) {
    throw new HttpError(404, 'not_found', 'Lecture not found.');
  }
  const lecture = snapshot.data();
  const now = Date.now();
  if (effectiveStatus(lecture) !== 'published') {
    throw new HttpError(403, 'lecture_unavailable', 'This lecture is not available now.');
  }
  const durationSeconds = await ensureAudioDuration(snapshot.ref, lecture);
  const [progressSnapshot, attendanceSnapshot] = await Promise.all([
    snapshot.ref.collection('progress').doc(identity.uid).get(),
    snapshot.ref.collection('attendance').doc(identity.uid).get(),
  ]);
  const progress = progressSnapshot.data() || {};
  const attendance = attendanceSnapshot.data() || {};
  const intervals = Array.isArray(progress.listenedIntervals)
    ? progress.listenedIntervals.filter((interval) => Number.isFinite(interval?.start)
      && Number.isFinite(interval?.end) && interval.end > interval.start)
    : [];
  const totalUniqueSeconds = uniqueSeconds(intervals);
  const expiresAt = Math.floor(mediaUrlExpiryMs(false, now) / 1000);
  const media = {};
  for (const key of ['audio', 'slides', 'video']) {
    if (lecture[key]) {
      media[key] = {
        url: createPrivateMediaUrl(lecture[key], expiresAt),
        format: lecture[key].format,
        durationSeconds: lecture[key].durationSeconds,
        originalFilename: lecture[key].originalFilename || '',
        bytes: lecture[key].bytes || 0,
        cacheVersion: key === 'audio'
          ? createHash('sha256').update(String(lecture[key].assetId || lecture[key].publicId)).digest('hex')
          : undefined,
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
      durationSeconds,
      attendanceStartsAt: lecture.availableFrom.toDate().toISOString(),
      attendanceClosesAt: lecture.availableUntil.toDate().toISOString(),
      attendanceOpen: isAttendanceLive(lecture, now),
      publishedAt: lecture.publishedAt.toDate().toISOString(),
      audio: media.audio,
      slides: media.slides,
      video: media.video || null,
      progress: {
        started: Boolean(progress.startedAt),
        uniqueSeconds: totalUniqueSeconds,
        engagementPercent: durationSeconds
          ? Math.min(100, Math.round(totalUniqueSeconds / durationSeconds * 10000) / 100)
          : 0,
        lastPositionSeconds: Number.isFinite(progress.lastPositionSeconds) ? progress.lastPositionSeconds : 0,
        lastAccessedAt: timestampDate(progress.updatedAt)?.toISOString() || null,
      },
      attendance: {
        recorded: attendanceSnapshot.exists,
        submittedAt: timestampDate(attendance.submittedAt)?.toISOString() || null,
        engagementPercent: Number(attendance.engagementPercent || 0),
      },
      expiresAt: new Date(expiresAt * 1000).toISOString(),
    },
  });
}

export default endpoint(handler, ['GET']);
