import { db, requireIdentity, timestampDate } from './_shared/firebase.mjs';
import { COURSE_ID } from './_shared/domain.mjs';
import { endpoint, HttpError, json, requireId } from './_shared/http.mjs';

async function handler(request) {
  await requireIdentity(request, ['lecturer']);
  const lectureId = new URL(request.url).searchParams.get('lectureId');
  if (!lectureId) throw new HttpError(400, 'invalid_input', 'Select a lecture first.');
  requireId(lectureId, 'Lecture ID');
  const lectureRef = db.collection('lectures').doc(lectureId);
  const [lectureSnapshot, studentsSnapshot, progressSnapshot, attendanceSnapshot] = await Promise.all([
    lectureRef.get(),
    db.collection('users').where('role', '==', 'student').get(),
    lectureRef.collection('progress').get(),
    lectureRef.collection('attendance').get(),
  ]);
  if (!lectureSnapshot.exists || lectureSnapshot.data().courseId !== COURSE_ID) {
    throw new HttpError(404, 'not_found', 'Lecture not found.');
  }
  const progressByStudent = new Map(progressSnapshot.docs.map((doc) => [doc.id, doc.data()]));
  const attendanceByStudent = new Map(attendanceSnapshot.docs.map((doc) => [doc.id, doc.data()]));
  const students = studentsSnapshot.docs.map((doc) => {
    const profile = doc.data();
    const progress = progressByStudent.get(doc.id);
    const attendance = attendanceByStudent.get(doc.id);
    return {
      uid: doc.id,
      fullName: profile.fullName || '',
      matricNumber: profile.matricNumber || '',
      department: profile.department || '',
      startedAt: timestampDate(progress?.startedAt)?.toISOString() || null,
      uniqueSeconds: Number(progress?.totalUniqueSeconds || 0),
      durationSeconds: Number(lectureSnapshot.data().audio?.durationSeconds || 0),
      engagementPercent: Number(progress?.engagementPercent || 0),
      thresholdMetAt: timestampDate(progress?.thresholdMetAt)?.toISOString() || null,
      attendanceAt: timestampDate(attendance?.submittedAt)?.toISOString() || null,
      state: attendance ? 'attendance' : progress?.thresholdMetAt ? 'threshold' : progress ? 'started' : 'not-started',
    };
  }).sort((a, b) => a.fullName.localeCompare(b.fullName));
  return json({
    lecture: { id: lectureId, title: lectureSnapshot.data().title, minEngagementPercent: lectureSnapshot.data().minEngagementPercent },
    summary: {
      notStarted: students.filter((student) => student.state === 'not-started').length,
      started: students.filter((student) => student.state !== 'not-started').length,
      thresholdMet: students.filter((student) => student.thresholdMetAt).length,
      attendanceSubmitted: students.filter((student) => student.attendanceAt).length,
    },
    students,
  });
}

export default endpoint(handler, ['GET']);
