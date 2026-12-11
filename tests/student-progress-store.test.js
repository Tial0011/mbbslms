import assert from 'node:assert/strict';
import test from 'node:test';
import {
  pendingStudentSeconds,
  splitProgressIntervals,
} from '../services/student-progress-store.js';

test('progress batches merge repeated intervals and split requests to server limits', () => {
  const batches = splitProgressIntervals([
    { start: 0, end: 240 },
    { start: 100, end: 260 },
    { start: 400, end: 401 },
  ]);

  assert.deepEqual(batches, [[
    { start: 0, end: 180 },
    { start: 180, end: 260 },
    { start: 400, end: 401 },
  ]]);
});

test('pending listening time counts only stored unique segments', () => {
  assert.equal(pendingStudentSeconds({ intervals: [{ start: 0, end: 20 }, { start: 30, end: 45 }] }), 35);
  assert.equal(pendingStudentSeconds(null), 0);
});
