import assert from 'node:assert/strict';
import test from 'node:test';
import studentDashboard from '../netlify/functions/student-dashboard.mjs';
import studentLecture from '../netlify/functions/student-lecture.mjs';
import progress from '../netlify/functions/progress.mjs';
import attendance from '../netlify/functions/attendance.mjs';

test('student dashboard and lecture APIs require a verified student session', async () => {
  for (const handler of [studentDashboard, studentLecture]) {
    const response = await handler(new Request('https://example.test/.netlify/functions/student'));
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'unauthenticated');
  }
});

test('progress and attendance submissions reject requests without authentication', async () => {
  const requests = [
    [progress, new Request('https://example.test/.netlify/functions/progress', { method: 'POST', body: '{}' })],
    [attendance, new Request('https://example.test/.netlify/functions/attendance', { method: 'POST', body: '{}' })],
  ];
  for (const [handler, request] of requests) {
    const response = await handler(request);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'unauthenticated');
  }
});

test('student dashboard endpoint does not accept methods outside its contract', async () => {
  const response = await studentDashboard(new Request('https://example.test/.netlify/functions/student-dashboard', {
    method: 'POST',
  }));
  assert.equal(response.status, 405);
});
