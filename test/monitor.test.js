import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyLookup, run } from '../scripts/check-result.js';

const env = {
  SIT_PRN: 'test-prn',
  ALERT_TO: 'student@example.com',
  ALERT_FROM: 'alerts@example.com',
  RESEND_API_KEY: 'test-key',
};
const pending = 'Semester - 7 Result not yet declared';
const ready = '<form>Enter Seat Number of Sem 7 * : <input><button>Generate OTP</button></form>';

test('recognizes the release form without treating other responses as released', () => {
  assert.equal(classifyLookup(pending), 'not-declared');
  assert.equal(classifyLookup(ready), 'available');
  assert.equal(classifyLookup('<form>Enter Seat Number of Sem 7 * : <input type="button" value="Generate OTP"></form>'), 'available');
  assert.equal(classifyLookup(ready.replace('7', '6')), 'unknown');
  assert.equal(classifyLookup(ready.replace('7', '6'), 6), 'available');
  assert.equal(classifyLookup('Server error'), 'unknown');
});

test('pending result never sends email', async () => {
  let calls = 0;
  const fetchMock = async () => { calls++; return new Response(pending); };
  assert.equal(await run(env, fetchMock, async () => {}), 'not-declared');
  assert.equal(calls, 1);
});

test('two positive checks send one email without requesting OTP', async () => {
  const urls = [];
  let sent;
  const fetchMock = async (url, options) => {
    urls.push(String(url));
    if (String(url).startsWith('https://api.resend.com')) {
      sent = { options, body: JSON.parse(options.body) };
      return Response.json({ id: 'email-id' });
    }
    return new Response(ready);
  };
  assert.equal(await run(env, fetchMock, async () => {}), 'alerted');
  assert.equal(urls.filter(url => url.includes('DspSeatnum')).length, 2);
  assert.ok(urls[0].includes('mksea=October+2026'));
  assert.equal(urls.filter(url => url.includes('genotp')).length, 0);
  assert.deepEqual(sent.body.to, ['student@example.com']);
  assert.match(sent.options.headers['Idempotency-Key'], /^sit-sem7-released-/);
});

test('manual previous-semester test emails without affecting the release alert', async () => {
  const urls = [];
  let sent;
  const fetchMock = async (url, options) => {
    urls.push(String(url));
    if (String(url).startsWith('https://api.resend.com')) {
      sent = { options, body: JSON.parse(options.body) };
      return Response.json({ id: 'test-email-id' });
    }
    return new Response(ready.replace('7', '6'));
  };
  assert.equal(await run({ ...env, TEST_PREVIOUS: 'true' }, fetchMock, async () => {}), 'test-alerted');
  assert.ok(urls[0].includes('mksea=April+2026'));
  assert.match(sent.body.subject, /^TEST:/);
  assert.match(sent.options.headers['Idempotency-Key'], /^sit-sem6-test-/);
});

test('changed or failed portal response does not send email', async () => {
  let calls = 0;
  const fetchMock = async () => new Response(++calls === 1 ? ready : pending);
  assert.equal(await run(env, fetchMock, async () => {}), 'not-declared');
  await assert.rejects(run(env, async () => new Response('error', { status: 503 }), async () => {}));
  await assert.rejects(run(env, async () => new Response('unknown'), async () => {}));
});
