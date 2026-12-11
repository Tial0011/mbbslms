import { db, requireIdentity, timestampDate } from './_shared/firebase.mjs';
import { COURSE_ID, effectiveStatus } from './_shared/domain.mjs';
import { endpoint, json } from './_shared/http.mjs';

function activityItem(type, label, date, detail) {
  return date ? { type, label, date: date.toISOString(), detail } : null;
}

async function count(query) {
  const result = await query.count().get();
  return result.data().count;
}

async function handler(request) {
  await requireIdentity(request, ['lecturer']);
  const studentQuery = db.collection('users').where('role', '==', 'student');
  const [totalStudents, mbbsStudents, bdsStudents, recentStudents, lecturesSnapshot] = await Promise.all([
    count(studentQuery),
    count(studentQuery.where('department', '==', 'MBBS')),
    count(studentQuery.where('department', '==', 'BDS')),
    db.collection('users').orderBy('createdAt', 'desc').limit(6).get(),
    db.collection('lectures').where('courseId', '==', COURSE_ID).get(),
  ]);

  const activity = [];
  for (const student of recentStudents.docs) {
    const data = student.data();
    if (data.role === 'student') {
      activity.push(activityItem('student', 'Student registered', timestampDate(data.createdAt), data.fullName));
    }
  }

  let publishedCount = 0;
  let draftCount = 0;
  let scheduledCount = 0;
  let closedCount = 0;
  let startedCount = 0;
  let thresholdCount = 0;
  let attendanceCount = 0;
  const lectures = [];

  await Promise.all(lecturesSnapshot.docs.map(async (doc) => {
    const data = doc.data();
    const status = effectiveStatus(data);
    if (data.publishedAt) publishedCount += 1;
    if (status === 'draft') draftCount += 1;
    if (status === 'scheduled') scheduledCount += 1;
    if (status === 'closed') closedCount += 1;
    const progressRef = doc.ref.collection('progress');
    const attendanceRef = doc.ref.collection('attendance');
    const [started, thresholdMet, attendanceTotal, recentAttendance] = await Promise.all([
      count(progressRef),
      count(progressRef.where('thresholdMetAt', '!=', null)),
      count(attendanceRef),
      attendanceRef.orderBy('submittedAt', 'desc').limit(5).get(),
    ]);
    startedCount += started;
    thresholdCount += thresholdMet;
    attendanceCount += attendanceTotal;
    for (const item of recentAttendance.docs) {
      const attendanceData = item.data();
      activity.push(activityItem('attendance', 'Attendance submitted', timestampDate(attendanceData.submittedAt), `${attendanceData.fullName || 'Student'} · ${data.title}`));
    }
    activity.push(activityItem(
      data.publishedAt ? 'lecture' : 'draft',
      data.publishedAt ? 'Lecture published' : 'Draft created',
      timestampDate(data.publishedAt) || timestampDate(data.createdAt),
      data.title,
    ));
    lectures.push({ id: doc.id, title: data.title, status });
  }));

  activity.sort((a, b) => (b?.date || '').localeCompare(a?.date || ''));
  return json({
    overview: {
      totalStudents,
      mbbsStudents,
      bdsStudents,
      totalLectures: lecturesSnapshot.size,
      publishedLectures: publishedCount,
      draftLectures: draftCount,
      scheduledLectures: scheduledCount,
      closedLectures: closedCount,
      studentsStarted: startedCount,
      studentsMetThreshold: thresholdCount,
      attendanceSubmissions: attendanceCount,
      recentActivity: activity.filter(Boolean).slice(0, 5),
    },
    lectures,
  });
}

export default endpoint(handler, ['GET']);
