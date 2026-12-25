const BASE = 'https://siuexam.siu.edu.in/rsstd';
const RESULT_ORIGIN = 'https://siuexam.siu.edu.in';
const DBNM = 'siucore';

export const SEASONS = [
  'October 2026', 'April 2026', 'October 2025', 'April 2025',
  'October 2024', 'April 2024', 'October 2023',
];

export class PortalError extends Error {}

function portalUrl(path, params) {
  const url = new URL(`${BASE}/${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url;
}

async function portalGet(url, timeout = 15000) {
  let response;
  try {
    response = await fetch(url, {
      headers: {
        Referer: `${BASE}/dsprslt?dbnm=${DBNM}`,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      },
      signal: AbortSignal.timeout(timeout),
      cache: 'no-store',
    });
  } catch {
    throw new PortalError('Could not reach the SIU exam portal. Please try again.');
  }
  if (!response.ok) throw new PortalError('The SIU exam portal did not respond successfully.');
  return response;
}

export function parseExamIds(html) {
  // The portal embeds these identifiers in a viewrsltn(...) onclick attribute.
  const decoded = html.replace(/&#(?:0*39|x0*27);|&apos;/gi, "'");
  const match = decoded.match(/\bonclick\s*=\s*["'][^"']*?viewrsltn\((\w+),\s*'([^']+)'\s*\)/i);
  return match ? { mrkexmid: match[1], siudbnm: match[2] } : null;
}

export function parsePdfUrl(html) {
  const match = html.match(/\bhref\s*=\s*"([^"]+\.pdf)"/i);
  if (!match) return null;
  // The existing portal links use ../.. to get back to the host root.
  const path = match[1].replace(/^\.\.\/\.\./, '');
  let url;
  try {
    url = new URL(path, RESULT_ORIGIN);
  } catch {
    throw new PortalError('The result PDF link was unexpected.');
  }
  if (url.origin !== RESULT_ORIGIN || !url.pathname.toLowerCase().endsWith('.pdf')) {
    throw new PortalError('The result PDF link was unexpected.');
  }
  return url;
}

export function validateDetails(input) {
  const prn = typeof input?.prn === 'string' ? input.prn.trim() : '';
  const seatno = typeof input?.seatno === 'string' ? input.seatno.trim() : '';
  const season = input?.season;
  if (!prn || !seatno || !SEASONS.includes(season) || prn.length > 40 || seatno.length > 40) {
    throw new TypeError('Enter your PRN, seat number, and a valid exam season.');
  }
  return { prn, seatno, season };
}

export async function findExam(prn, season) {
  const response = await portalGet(portalUrl('DspSeatnum', { dbnm: DBNM, prn, mksea: season }));
  const ids = parseExamIds(await response.text());
  if (!ids) throw new PortalError('No result found for that PRN and season. Check your details.');
  return ids;
}

function resultParams(details, ids) {
  return {
    dbnm: DBNM, mrkexmid: ids.mrkexmid, siudbnm: ids.siudbnm,
    seatno: details.seatno, p: details.prn, se: details.season,
  };
}

export async function sendOtp(details) {
  const ids = await findExam(details.prn, details.season);
  await portalGet(portalUrl('genotp', resultParams(details, ids)));
}

export async function getResult(details, otp) {
  // Vercel Functions do not retain Streamlit session_state between requests.
  // Repeat the lookup rather than store student details or portal IDs on a server.
  const ids = await findExam(details.prn, details.season);
  const response = await portalGet(portalUrl('viewrsltnw', {
    ...resultParams(details, ids), otp,
  }));
  const pdfUrl = parsePdfUrl(await response.text());
  if (!pdfUrl) return null;
  return portalGet(pdfUrl, 20000);
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new TypeError('Send a valid JSON request.');
  }
}

export function jsonError(error) {
  const status = error instanceof TypeError ? 400 : error instanceof PortalError ? 502 : 500;
  if (status === 500) console.error('Unexpected result checker error:', error);
  return Response.json(
    { error: status === 500 ? 'Something went wrong. Please try again.' : error.message },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}
