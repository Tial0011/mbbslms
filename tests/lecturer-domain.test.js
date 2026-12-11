import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countNotStartedStudents,
  engagementState,
  effectiveStatus,
  isAttendanceLive,
  mergeIntervals,
  studentProgressStatus,
  uniqueSeconds,
} from '../netlify/functions/_shared/domain.mjs';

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
