import { db, requireIdentity, timestampDate } from './_shared/firebase.mjs';
import { COURSE_ID, effectiveStatus } from './_shared/domain.mjs';
import { endpoint, json } from './_shared/http.mjs';
import { ensureCourse } from './_shared/lectures.mjs';

function activityItem(type, label, date, detail) {
  return date ? { type, label, date: date.toISOString(), detail } : null;
}

async function handler(request) {
  await requireIdentity(request, ['lecturer']);
  await ensureCourse();
  const [studentsSnapshot, lecturesSnapshot] = await Promise.all([
    db.collection('users').where('role', '==', 'student').get(),
    db.collection('lectures').where('courseId', '==', COURSE_ID).get(),
  ]);

  let mbbsCount = 0;
  let bdsCount = 0;
  const activity = [];
  for (const student of studentsSnapshot.docs) {
    const data = student.data();
    if (data.department === 'MBBS') mbbsCount += 1;
    if (data.department === 'BDS') bdsCount += 1;
    activity.push(activityItem('student', 'Student registered', timestampDate(data.createdAt), data.fullName));
  }

  let publishedCount = 0;
  let draftCount = 0;
  let scheduledCount = 0;
  let closedCount = 0;
  let startedCount = 0;
  let thresholdCount = 0;
  let attendanceCount = 0;
  const lectures = [];

  for (const doc of lecturesSnapshot.docs) {
    const data = doc.data();
    const status = effectiveStatus(data);
    if (data.publishedAt) publishedCount += 1;
    if (status === 'draft') draftCount += 1;
    if (status === 'scheduled') scheduledCount += 1;
    if (status === 'closed') closedCount += 1;
    const [progress, attendance] = await Promise.all([
      doc.ref.collection('progress').get(),
      doc.ref.collection('attendance').get(),
    ]);
    startedCount += progress.size;
    thresholdCount += progress.docs.filter((item) => Boolean(item.data().thresholdMetAt)).length;
    attendanceCount += attendance.size;
    for (const item of attendance.docs) {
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
  }

  activity.sort((a, b) => (b?.date || '').localeCompare(a?.date || ''));
  return json({
    overview: {
      totalStudents: studentsSnapshot.size,
      mbbsStudents: mbbsCount,
      bdsStudents: bdsCount,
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
