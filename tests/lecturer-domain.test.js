import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countNotStartedStudents,
  effectiveStatus,
  mergeIntervals,
  uniqueSeconds,
} from '../netlify/functions/_shared/domain.mjs';

test('lecture availability transitions at the configured start and close times', () => {
  const start = Date.parse('2026-05-01T10:00:00.000Z');
  const end = Date.parse('2026-05-01T12:00:00.000Z');
  const lecture = {
    publishedAt: new Date(start - 1000),
    availableFrom: new Date(start),
    availableUntil: new Date(end),
  };

  assert.equal(effectiveStatus({ ...lecture, publishedAt: null }, start), 'draft');
  assert.equal(effectiveStatus(lecture, start - 1), 'scheduled');
  assert.equal(effectiveStatus(lecture, start), 'published');
  assert.equal(effectiveStatus(lecture, end - 1), 'published');
  assert.equal(effectiveStatus(lecture, end), 'closed');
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
