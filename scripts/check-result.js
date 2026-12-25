import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const LOOKUP_URL = 'https://siuexam.siu.edu.in/rsstd/DspSeatnum';
const TARGET = { season: 'October 2026', semester: 7 };
const TEST_TARGET = { season: 'April 2026', semester: 6 };

export function classifyLookup(html, semester = 7) {
  const visible = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ').trim();

  if (new RegExp(`Semester\\s*-?\\s*${semester}\\s+Result\\s+not\\s+yet\\s+declared`, 'i').test(visible)) {
    return 'not-declared';
  }
  if (new RegExp(`Enter\\s+Seat\\s+Number\\s+of\\s+Sem(?:ester)?\\s*-?\\s*${semester}\\b`, 'i').test(visible)
      && /Generate\s+OTP/i.test(html)) {
    return 'available';
  }
  return 'unknown';
}

export async function checkResult(prn, target = TARGET, fetchImpl = fetch) {
  const url = new URL(LOOKUP_URL);
  url.search = new URLSearchParams({ dbnm: 'siucore', prn, mksea: target.season }).toString();
  const response = await fetchImpl(url, {
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(15000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Portal returned HTTP ${response.status}`);
  return classifyLookup(await response.text(), target.semester);
}

export async function sendAlert({ prn, to, from, apiKey, target, testMode }, fetchImpl = fetch) {
  const id = createHash('sha256').update(prn).digest('hex').slice(0, 24);
  const response = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `sit-sem${target.semester}-${testMode ? 'test' : 'released'}-${id}`,
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: testMode ? 'TEST: SIT result alert email' : 'SIT Semester 7 result appears available',
      text: testMode
        ? 'This is a test of the email alert using the released April 2026 Semester 6 lookup. The October 2026 Semester 7 monitor remains active.'
        : 'The SIU result lookup now shows the Semester 7 seat-number and OTP form. Check your result at https://siuexam.siu.edu.in/forms/resultview.html . This is an availability alert, not a confirmation of your individual grade sheet.',
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
}

export async function run(env = process.env, fetchImpl = fetch, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  const { SIT_PRN: prn, ALERT_TO: to, ALERT_FROM: from, RESEND_API_KEY: apiKey } = env;
  if (!prn || !to || !from || !apiKey) throw new Error('Missing monitor secrets');
  const testMode = env.TEST_PREVIOUS === 'true';
  const target = testMode ? TEST_TARGET : TARGET;

  const first = await checkResult(prn, target, fetchImpl);
  if (first === 'not-declared') return 'not-declared';
  if (first !== 'available') throw new Error('Unrecognized portal response; no email sent');

  await wait(5000);
  const second = await checkResult(prn, target, fetchImpl);
  if (second !== 'available') {
    if (second === 'not-declared') return 'not-declared';
    throw new Error('Portal response changed; no email sent');
  }

  await sendAlert({ prn, to, from, apiKey, target, testMode }, fetchImpl);
  return testMode ? 'test-alerted' : 'alerted';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  run().then(status => console.log(status)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
