import { FieldValue } from 'firebase-admin/firestore';
import { db, requireIdentity } from './_shared/firebase.mjs';
import { COURSE_ID, effectiveStatus, isAudioProgressComplete, mergeIntervals, uniqueSeconds } from './_shared/domain.mjs';
import { ensureAudioDuration } from './_shared/lectures.mjs';
import { endpoint, HttpError, json, readJson, requireId } from './_shared/http.mjs';

async function handler(request) {
  const identity = await requireIdentity(request, ['student']);
  const input = await readJson(request);
  const lectureId = requireId(input.lectureId, 'Lecture ID');
  const lectureRef = db.collection('lectures').doc(lectureId);
  const progressRef = lectureRef.collection('progress').doc(identity.uid);
  const lectureSnapshot = await lectureRef.get();
  if (!lectureSnapshot.exists || lectureSnapshot.data().courseId !== COURSE_ID) {
    throw new HttpError(404, 'not_found', 'Lecture not found.');
  }
  const lecture = lectureSnapshot.data();
  if (effectiveStatus(lecture) !== 'published') {
    throw new HttpError(403, 'lecture_unavailable', 'This lecture is not available now.');
  }
  const duration = await ensureAudioDuration(lectureRef, lecture);
  const incoming = input.intervals;
  if (!Array.isArray(incoming) || incoming.length === 0 || incoming.length > 100) {
    throw new HttpError(400, 'invalid_input', 'Provide up to 100 listened audio intervals.');
  }
  const lastPositionSeconds = input.lastPositionSeconds;
  if (lastPositionSeconds !== undefined
    && (!Number.isFinite(lastPositionSeconds) || lastPositionSeconds < 0 || lastPositionSeconds > duration)) {
    throw new HttpError(400, 'invalid_input', 'The saved playback position is invalid.');
  }
  for (const interval of incoming) {
    if (!interval || !Number.isFinite(interval.start) || !Number.isFinite(interval.end)
      || interval.start < 0 || interval.end <= interval.start || interval.end > duration
      || interval.end - interval.start > 180) {
      throw new HttpError(400, 'invalid_input', 'A listened audio interval is invalid.');
    }
  }

  let result;
  await db.runTransaction(async (transaction) => {
    const currentSnapshot = await transaction.get(progressRef);
    const current = currentSnapshot.data() || {};
    const existingIntervals = Array.isArray(current.listenedIntervals) ? current.listenedIntervals : [];
    const existingTotal = uniqueSeconds(existingIntervals);
    if (isAudioProgressComplete(existingTotal, duration)) {
      result = {
        uniqueSeconds: existingTotal,
        durationSeconds: duration,
        engagementPercent: 100,
        thresholdMet: Boolean(current.thresholdMetAt)
          || existingTotal / duration * 100 >= lecture.minEngagementPercent,
      };
      return;
    }
    const listenedIntervals = mergeIntervals(existingIntervals, incoming, duration);
    if (listenedIntervals.length > 1000) {
      throw new HttpError(400, 'too_many_intervals', 'Progress has too many separate intervals.');
    }
    const total = uniqueSeconds(listenedIntervals);
    const metThreshold = total / duration * 100 >= lecture.minEngagementPercent;
    transaction.set(progressRef, {
      uid: identity.uid,
      courseId: COURSE_ID,
      listenedIntervals,
      totalUniqueSeconds: total,
      engagementPercent: Math.min(100, Math.round(total / duration * 10000) / 100),
      ...(lastPositionSeconds === undefined ? {} : { lastPositionSeconds }),
      startedAt: current.startedAt || FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      ...(metThreshold && !current.thresholdMetAt ? { thresholdMetAt: FieldValue.serverTimestamp() } : {}),
    }, { merge: true });
    result = {
      uniqueSeconds: total,
      durationSeconds: duration,
      engagementPercent: Math.min(100, Math.round(total / duration * 10000) / 100),
      thresholdMet: Boolean(current.thresholdMetAt) || metThreshold,
    };
  });
  return json({ progress: result });
}

export default endpoint(handler, ['POST']);
