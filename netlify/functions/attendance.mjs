import { db, requireIdentity, timestampDate } from './_shared/firebase.mjs';
import { COURSE_ID, effectiveStatus, isAttendanceLive } from './_shared/domain.mjs';
import { ensureAudioDuration } from './_shared/lectures.mjs';
import { endpoint, HttpError, json, readJson, requireId } from './_shared/http.mjs';

async function handler(request) {
  const identity = await requireIdentity(request, request.method === 'POST' ? ['student'] : ['lecturer']);
  if (request.method === 'GET') {
    const lectureId = new URL(request.url).searchParams.get('lectureId');
    if (!lectureId) throw new HttpError(400, 'invalid_input', 'Select a lecture first.');
    requireId(lectureId, 'Lecture ID');
    const lectureRef = db.collection('lectures').doc(lectureId);
    const lectureSnapshot = await lectureRef.get();
    if (!lectureSnapshot.exists || lectureSnapshot.data().courseId !== COURSE_ID) {
      throw new HttpError(404, 'not_found', 'Lecture not found.');
    }
    const snapshot = await lectureRef.collection('attendance').get();
    const rows = snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        uid: doc.id,
        fullName: data.fullName || '',
        matricNumber: data.matricNumber || '',
        department: data.department || '',
        submittedAt: timestampDate(data.submittedAt)?.toISOString() || null,
        engagementPercent: data.engagementPercent || 0,
      };
    }).sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
    return json({ lecture: { id: lectureId, title: lectureSnapshot.data().title }, attendance: rows });
  }

  const input = await readJson(request);
  const lectureId = requireId(input.lectureId, 'Lecture ID');
  const lectureRef = db.collection('lectures').doc(lectureId);
  const attendanceRef = lectureRef.collection('attendance').doc(identity.uid);
  const progressRef = lectureRef.collection('progress').doc(identity.uid);
  const [lectureSnapshot, progressSnapshot, existingAttendance] = await Promise.all([
    lectureRef.get(),
    progressRef.get(),
    attendanceRef.get(),
  ]);
  if (!lectureSnapshot.exists || lectureSnapshot.data().courseId !== COURSE_ID) {
    throw new HttpError(404, 'not_found', 'Lecture not found.');
  }
  if (existingAttendance.exists) {
    return json({
      submitted: true,
      alreadyRecorded: true,
      submittedAt: timestampDate(existingAttendance.data().submittedAt)?.toISOString() || null,
    });
  }
  const lecture = lectureSnapshot.data();
  const now = Date.now();
  if (effectiveStatus(lecture) !== 'published' || !isAttendanceLive(lecture, now)) {
    throw new HttpError(403, 'attendance_closed', 'Attendance is only open during the scheduled attendance period.');
  }
  const progress = progressSnapshot.data();
  const duration = await ensureAudioDuration(lectureRef, lecture);
  const totalUniqueSeconds = Number(progress?.totalUniqueSeconds || 0);
  if (!duration || totalUniqueSeconds / duration * 100 < lecture.minEngagementPercent) {
    throw new HttpError(403, 'threshold_not_met', 'Complete the required unique audio engagement before submitting attendance.');
  }
  const profile = identity.profile;
  if (!profile.fullName || !profile.matricNumber || !['MBBS', 'BDS'].includes(profile.department)) {
    throw new HttpError(403, 'profile_incomplete', 'Your student profile is incomplete.');
  }

  let submittedAt;
  let alreadyRecorded = false;
  try {
    await db.runTransaction(async (transaction) => {
      const existing = await transaction.get(attendanceRef);
      if (existing.exists) {
        alreadyRecorded = true;
        submittedAt = timestampDate(existing.data().submittedAt)?.toISOString() || null;
        return;
      }
      const recordedAt = new Date();
      transaction.create(attendanceRef, {
        uid: identity.uid,
        fullName: profile.fullName,
        matricNumber: profile.matricNumber,
        department: profile.department,
        submittedAt: recordedAt,
        engagementPercent: Math.min(100, Math.round(totalUniqueSeconds / duration * 10000) / 100),
        totalUniqueSeconds,
        courseId: COURSE_ID,
      });
      submittedAt = recordedAt.toISOString();
    });
  } catch (error) {
    console.error('Attendance submission failed:', error);
    throw new HttpError(500, 'attendance_failed', 'Attendance could not be saved. Try again.');
  }
  return json({ submitted: true, alreadyRecorded, submittedAt }, alreadyRecorded ? 200 : 201);
}

export default endpoint(handler, ['GET', 'POST']);
