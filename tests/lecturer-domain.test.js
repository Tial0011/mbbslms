import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareAttendanceByMatric,
  countNotStartedStudents,
  engagementState,
  effectiveStatus,
  isAudioProgressComplete,
  isAttendanceLive,
  mergeIntervals,
  studentProgressStatus,
  uniqueSeconds,
} from '../netlify/functions/_shared/domain.mjs';

test('attendance reports sort naturally by matric number, not submission time', () => {
  const rows = [
    { matricNumber: 'MBBS/2024/10', fullName: 'Ten', submittedAt: '2026-12-11T18:00:00.000Z' },
    { matricNumber: 'MBBS/2024/2', fullName: 'Two', submittedAt: '2026-12-11T17:00:00.000Z' },
    { matricNumber: '', fullName: 'No matric', submittedAt: '2026-12-11T19:00:00.000Z' },
  ];

  assert.deepEqual(
    rows.sort(compareAttendanceByMatric).map((row) => row.fullName),
    ['Two', 'Ten', 'No matric'],
  );
});

test('published lectures remain available outside the attendance window', () => {
  const start = Date.parse('2026-05-01T10:00:00.000Z');
  const end = Date.parse('2026-05-01T12:00:00.000Z');
  const lecture = {
    publishedAt: new Date(start - 1000),
    availableFrom: new Date(start),
    availableUntil: new Date(end),
  };

  assert.equal(effectiveStatus({ ...lecture, publishedAt: null }), 'draft');
  assert.equal(effectiveStatus(lecture), 'published');
  assert.equal(effectiveStatus({ ...lecture, availableUntil: new Date(start - 1) }), 'published');
  assert.equal(effectiveStatus({ ...lecture, availableUntil: new Date(end) }), 'published');
  assert.equal(isAttendanceLive(lecture, start - 1), false);
  assert.equal(isAttendanceLive(lecture, start), true);
  assert.equal(isAttendanceLive(lecture, end - 1), true);
  assert.equal(isAttendanceLive(lecture, end), false);
});

test('engagement reports omit students who have not started', () => {
  assert.equal(engagementState(null, null), null);
  assert.equal(engagementState({ startedAt: new Date() }, null), 'started');
  assert.equal(engagementState({ startedAt: new Date(), thresholdMetAt: new Date() }, null), 'threshold');
  assert.equal(engagementState(null, { submittedAt: new Date() }), 'attendance');
});

test('student progress distinguishes eligibility, full completion, and recorded attendance', () => {
  assert.equal(studentProgressStatus({ started: false, uniqueSeconds: 0 }, false, 100, 75), 'not_started');
  assert.equal(studentProgressStatus({ started: true, uniqueSeconds: 40 }, false, 100, 75), 'in_progress');
  assert.equal(studentProgressStatus({ started: true, uniqueSeconds: 75 }, false, 100, 75), 'attendance_eligible');
  assert.equal(studentProgressStatus({ started: true, uniqueSeconds: 100 }, false, 100, 75), 'completed');
  assert.equal(studentProgressStatus({ started: true, uniqueSeconds: 75 }, true, 100, 75), 'attendance_recorded');
});

test('completed audio progress requires the full known duration', () => {
  assert.equal(isAudioProgressComplete(99.9, 100), false);
  assert.equal(isAudioProgressComplete(100, 100), true);
  assert.equal(isAudioProgressComplete(120, 100), true);
  assert.equal(isAudioProgressComplete(100, 0), false);
});

test('overlapping or repeated playback intervals count only unique audio portions', () => {
  const merged = mergeIntervals(
    [{ start: 0, end: 30 }, { start: 60, end: 90 }],
    [{ start: 20, end: 45 }, { start: 60, end: 90 }],
    120,
  );

  assert.deepEqual(merged, [{ start: 0, end: 45 }, { start: 60, end: 90 }]);
  assert.equal(uniqueSeconds(merged), 75);
});

test('not-started count excludes unregistered progress records', () => {
  assert.equal(
    countNotStartedStudents(new Set(['student-a', 'student-b']), new Set(['student-a', 'deleted-user'])),
    1,
  );
});
