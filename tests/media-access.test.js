import assert from 'node:assert/strict';
import test from 'node:test';
import { mediaUrlExpiryMs } from '../netlify/functions/_shared/media.mjs';

test('lecturer preview links remain valid for five minutes', () => {
  const now = 1_800_000_000_000;

  assert.equal(mediaUrlExpiryMs(true, now), now + 5 * 60 * 1000);
});

test('student media links stay valid for an hour for long playback and slide sessions', () => {
  const now = 1_800_000_000_000;

  assert.equal(mediaUrlExpiryMs(false, now), now + 60 * 60 * 1000);
});
