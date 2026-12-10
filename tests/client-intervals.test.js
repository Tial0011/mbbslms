import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeIntervals, progressPayload, splitIntervals, uniqueSeconds } from '../scripts/intervals.js';

test('mergeIntervals combines overlapping and touching spans', () => {
  const merged = mergeIntervals([
    { start: 10, end: 20 },
    { start: 18, end: 30 },
    { start: 30, end: 35 },
    { start: 60, end: 62 },
  ], 120);

  assert.deepEqual(merged, [{ start: 10, end: 35 }, { start: 60, end: 62 }]);
  assert.equal(uniqueSeconds(merged), 27);
});

test('mergeIntervals clamps to the recording length and drops empty spans', () => {
  const merged = mergeIntervals([
    { start: -3, end: 4 },
    { start: 118, end: 200 },
    { start: 50, end: 50 },
  ], 120);

  assert.deepEqual(merged, [{ start: 0, end: 4 }, { start: 118, end: 120 }]);
});

test('mergeIntervals ignores non-numeric values', () => {
  assert.deepEqual(mergeIntervals([{ start: NaN, end: 10 }, { start: 1, end: Infinity }], 30), []);
});

test('splitIntervals keeps every part inside the server limit', () => {
  const parts = splitIntervals([{ start: 0, end: 300 }], 120);

  assert.equal(parts.length, 3);
  for (const part of parts) assert.ok(part.end - part.start <= 120);
  assert.equal(uniqueSeconds(parts), 300);
});

test('progressPayload rounds and stays within the endpoint limits', () => {
  const payload = progressPayload([
    { start: 0, end: 179.9996 },
    { start: 10, end: 20 },
    { start: 400, end: 900 },
  ], 900);

  assert.ok(payload.length <= 100);
  for (const part of payload) assert.ok(part.end - part.start <= 120);
  assert.ok(payload.every((part) => Number.isFinite(part.start) && Number.isFinite(part.end)));
  // 0-180 (once) plus 400-900
  assert.equal(uniqueSeconds(mergeIntervals(payload, 900)), 680);
});
