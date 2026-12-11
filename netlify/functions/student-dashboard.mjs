import { db, requireIdentity, timestampDate } from './_shared/firebase.mjs';
import {
  COURSE_ID,
  effectiveStatus,
  isAttendanceLive,
  studentProgressStatus,
  uniqueSeconds,
} from './_shared/domain.mjs';
import { endpoint, json } from './_shared/http.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;

function iso(value) {
  return timestampDate(value)?.toISOString() || null;
}

function notificationsFor(lectures, now) {
  const notifications = [];
  for (const lecture of lectures) {
    const publishedAt = Date.parse(lecture.publishedAt || '');
    const opensAt = Date.parse(lecture.attendanceStartsAt || '');
    const closesAt = Date.parse(lecture.attendanceClosesAt || '');

    if (Number.isFinite(publishedAt) && now - publishedAt <= 7 * DAY_MS) {
      notifications.push({
        id: `published-${lecture.id}-${lecture.publishedAt}`,
        kind: 'new_lecture',
        lectureId: lecture.id,
        title: 'New lecture published',
        message: `${lecture.title} is ready to study.`,
        createdAt: lecture.publishedAt,
      });
    }
    if (lecture.attendanceOpen) {
      notifications.push({
        id: `attendance-open-${lecture.id}-${lecture.attendanceStartsAt}`,
        kind: 'attendance_open',
        lectureId: lecture.id,
        title: 'Attendance is open',
        message: `You can mark attendance for ${lecture.title} if you meet its engagement threshold.`,
        createdAt: Number.isFinite(opensAt) ? new Date(opensAt).toISOString() : new Date(now).toISOString(),
      });
    }
    if (Number.isFinite(closesAt) && closesAt > now && closesAt - now <= DAY_MS) {
      notifications.push({
        id: `attendance-closing-${lecture.id}-${lecture.attendanceClosesAt}`,
        kind: 'attendance_closing',
        lectureId: lecture.id,
        title: 'Attendance window closing soon',
        message: `Attendance for ${lecture.title} closes ${new Date(closesAt).toLocaleString()}.`,
        createdAt: new Date(now).toISOString(),
      });
    }
    if (lecture.attendance.recorded) {
      notifications.push({
        id: `attendance-recorded-${lecture.id}`,
        kind: 'attendance_recorded',
        lectureId: lecture.id,
        title: 'Attendance recorded',
        message: `Your attendance for ${lecture.title} has been saved.`,
        createdAt: lecture.attendance.submittedAt,
      });
    }
    if (Number.isFinite(closesAt) && closesAt <= now && now - closesAt <= 7 * DAY_MS) {
      notifications.push({
        id: `attendance-closed-${lecture.id}-${lecture.attendanceClosesAt}`,
        kind: 'attendance_closed',
        lectureId: lecture.id,
        title: 'Attendance window closed',
        message: `Attendance has closed for ${lecture.title}; its published materials remain available.`,
        createdAt: new Date(closesAt).toISOString(),
      });
    }
  }
  return notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function handler(request) {
  const identity = await requireIdentity(request, ['student']);
  const now = Date.now();
  const snapshot = await db.collection('lectures').where('courseId', '==', COURSE_ID).get();
  const published = snapshot.docs.filter((doc) => effectiveStatus(doc.data()) === 'published');

  const lectures = await Promise.all(published.map(async (doc) => {
    const data = doc.data();
    const [progressSnapshot, attendanceSnapshot] = await Promise.all([
      doc.ref.collection('progress').doc(identity.uid).get(),
      doc.ref.collection('attendance').doc(identity.uid).get(),
    ]);
    const progress = progressSnapshot.data() || {};
    const attendanceData = attendanceSnapshot.data() || {};
    const durationSeconds = Number(data.audio?.durationSeconds) || 0;
    const intervals = Array.isArray(progress.listenedIntervals)
      ? progress.listenedIntervals.filter((interval) => Number.isFinite(interval?.start)
        && Number.isFinite(interval?.end) && interval.end > interval.start)
      : [];
    const totalUniqueSeconds = uniqueSeconds(intervals);
    const engagementPercent = durationSeconds
      ? Math.min(100, Math.round(totalUniqueSeconds / durationSeconds * 10000) / 100)
      : 0;
    const attendanceRecorded = attendanceSnapshot.exists;
    const status = studentProgressStatus(
      { started: Boolean(progress.startedAt), uniqueSeconds: totalUniqueSeconds },
      attendanceRecorded,
      durationSeconds,
      Number(data.minEngagementPercent || 75),
    );

    return {
      id: doc.id,
      title: data.title,
      topic: data.topic,
      description: data.description,
      publishedAt: iso(data.publishedAt),
      attendanceStartsAt: iso(data.availableFrom),
      attendanceClosesAt: iso(data.availableUntil),
      attendanceOpen: isAttendanceLive(data, now),
      minEngagementPercent: Number(data.minEngagementPercent || 75),
      durationSeconds,
      audioFormat: data.audio?.format || '',
      slidesFormat: data.slides?.format || '',
      videoAvailable: Boolean(data.video),
      progress: {
        started: Boolean(progress.startedAt),
        status,
        uniqueSeconds: totalUniqueSeconds,
        engagementPercent,
        lastPositionSeconds: Number.isFinite(progress.lastPositionSeconds) ? progress.lastPositionSeconds : 0,
        lastAccessedAt: iso(progress.updatedAt),
      },
      attendance: {
        recorded: attendanceRecorded,
        submittedAt: iso(attendanceData.submittedAt),
        engagementPercent: Number(attendanceData.engagementPercent || 0),
      },
    };
  }));
  lectures.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));

  const attendanceRecords = lectures
    .filter((lecture) => lecture.attendance.recorded)
    .map((lecture) => ({
      lectureId: lecture.id,
      title: lecture.title,
      topic: lecture.topic,
      submittedAt: lecture.attendance.submittedAt,
      engagementPercent: lecture.attendance.engagementPercent,
    }))
    .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));

  return json({
    course: { id: COURSE_ID, title: 'Physiology', code: 'PHS' },
    student: {
      uid: identity.uid,
      fullName: identity.profile.fullName,
      matricNumber: identity.profile.matricNumber,
      department: identity.profile.department,
      email: identity.profile.email || identity.token.email || '',
    },
    summary: {
      availableLectures: lectures.length,
      lecturesStarted: lectures.filter((lecture) => lecture.progress.started).length,
      lecturesCompleted: lectures.filter((lecture) => lecture.progress.status === 'completed').length,
      attendanceRecords: attendanceRecords.length,
      pendingAttendanceOpportunities: lectures.filter((lecture) => lecture.attendanceOpen
        && !lecture.attendance.recorded).length,
    },
    lectures,
    attendanceRecords,
    notifications: notificationsFor(lectures, now),
  });
}

export default endpoint(handler, ['GET']);
