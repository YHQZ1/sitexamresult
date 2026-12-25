import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const LOOKUP_URL = 'https://siuexam.siu.edu.in/rsstd/DspSeatnum';
const SEASON = 'October 2026';

export function classifyLookup(html) {
  const visible = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ').trim();

  if (/Semester\s*-?\s*7\s+Result\s+not\s+yet\s+declared/i.test(visible)) {
    return 'not-declared';
  }
  if (/Enter\s+Seat\s+Number\s+of\s+Sem(?:ester)?\s*-?\s*7\b/i.test(visible)
      && /Generate\s+OTP/i.test(html)) {
    return 'available';
  }
  return 'unknown';
}

export async function checkResult(prn, fetchImpl = fetch) {
  const url = new URL(LOOKUP_URL);
  url.search = new URLSearchParams({ dbnm: 'siucore', prn, mksea: SEASON }).toString();
  const response = await fetchImpl(url, {
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(15000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Portal returned HTTP ${response.status}`);
  return classifyLookup(await response.text());
}

export async function sendAlert({ prn, to, from, apiKey }, fetchImpl = fetch) {
  const id = createHash('sha256').update(prn).digest('hex').slice(0, 24);
  const response = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `sit-sem7-released-${id}`,
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: 'SIT Semester 7 result appears available',
      text: 'The SIU result lookup now shows the Semester 7 seat-number and OTP form. Check your result at https://siuexam.siu.edu.in/forms/resultview.html . This is an availability alert, not a confirmation of your individual grade sheet.',
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
}

export async function run(env = process.env, fetchImpl = fetch, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  const { SIT_PRN: prn, ALERT_TO: to, ALERT_FROM: from, RESEND_API_KEY: apiKey } = env;
  if (!prn || !to || !from || !apiKey) throw new Error('Missing monitor secrets');

  const first = await checkResult(prn, fetchImpl);
  if (first === 'not-declared') return 'not-declared';
  if (first !== 'available') throw new Error('Unrecognized portal response; no email sent');

  await wait(5000);
  const second = await checkResult(prn, fetchImpl);
  if (second !== 'available') {
    if (second === 'not-declared') return 'not-declared';
    throw new Error('Portal response changed; no email sent');
  }

  await sendAlert({ prn, to, from, apiKey }, fetchImpl);
  return 'alerted';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  run().then(status => console.log(status)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
