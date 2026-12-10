import assert from 'node:assert/strict';
import test from 'node:test';
import { mediaUrlExpiryMs } from '../netlify/functions/_shared/media.mjs';

test('lecturer preview links remain valid for five minutes', () => {
  const now = 1_800_000_000_000;

  assert.equal(mediaUrlExpiryMs(true, now, now + 10_000_000), now + 5 * 60 * 1000);
});

test('student media links last one minute and never outlive availability', () => {
  const now = 1_800_000_000_000;

  assert.equal(mediaUrlExpiryMs(false, now, now + 10_000_000), now + 60 * 1000);
  assert.equal(mediaUrlExpiryMs(false, now, now + 30_000), now + 30_000);
});
