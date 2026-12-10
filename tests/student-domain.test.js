import assert from 'node:assert/strict';
import test from 'node:test';
import { serializeStudentLecture } from '../netlify/functions/_shared/student.mjs';

const timestamp = { toDate: () => new Date('2026-12-10T10:00:00.000Z') };

function lecture(overrides = {}) {
  return {
    title: 'Introduction to osteology',
    topic: 'Bone tissue',
    description: 'First lecture',
    minEngagementPercent: 80,
    availableFrom: timestamp,
    availableUntil: timestamp,
    audio: { publicId: 'mbbslms/lectures/audio-1', format: 'mp3', durationSeconds: 600, secureUrl: 'https://secret' },
    slides: { publicId: 'mbbslms/lectures/slides-1', format: 'pdf' },
    video: null,
    ...overrides,
  };
}

test('a lecture is serialised without any playable URLs', () => {
  const result = serializeStudentLecture('lec-1', lecture(), { engagementPercent: 42.5, totalUniqueSeconds: 255 }, null);

  assert.equal(result.id, 'lec-1');
  assert.equal(result.title, 'Introduction to osteology');
  assert.equal(result.minEngagementPercent, 80);
  assert.deepEqual(result.audio, { format: 'mp3', durationSeconds: 600 });
  assert.deepEqual(result.slides, { format: 'pdf', durationSeconds: null });
  assert.equal(result.video, null);
  assert.equal(result.availableUntil, '2026-12-10T10:00:00.000Z');
  assert.equal(JSON.stringify(result).includes('secret'), false);
  assert.equal(JSON.stringify(result).includes('publicId'), false);
});

test('progress is summarised for the student', () => {
  const result = serializeStudentLecture('lec-1', lecture(), {
    engagementPercent: 81,
    totalUniqueSeconds: 486,
    thresholdMetAt: timestamp,
    startedAt: timestamp,
  }, {});

  assert.deepEqual(result.progress, {
    engagementPercent: 81,
    uniqueSeconds: 486,
    thresholdMet: true,
    started: true,
  });
  assert.equal(result.attendance, null);
});

test('missing progress and attendance are safe values', () => {
  const result = serializeStudentLecture('lec-1', lecture(), undefined, null);

  assert.deepEqual(result.progress, {
    engagementPercent: 0,
    uniqueSeconds: 0,
    thresholdMet: false,
    started: false,
  });
  assert.equal(result.attendance, null);
});

test('attendance submission time is exposed once marked', () => {
  const result = serializeStudentLecture('lec-1', lecture(), {}, { submittedAt: timestamp });

  assert.deepEqual(result.attendance, { submittedAt: '2026-12-10T10:00:00.000Z' });
});

test('engagement percentages outside 0-100 are clamped', () => {
  assert.equal(serializeStudentLecture('a', lecture(), { engagementPercent: 260 }).progress.engagementPercent, 100);
  assert.equal(serializeStudentLecture('a', lecture(), { engagementPercent: -5 }).progress.engagementPercent, 0);
  assert.equal(serializeStudentLecture('a', lecture(), { engagementPercent: 'nope' }).progress.engagementPercent, 0);
});
