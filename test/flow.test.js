import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import lookup from '../api/lookup.js';
import verify from '../api/verify.js';
import { parseExamIds, parsePdfUrl } from '../lib/siu.js';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const details = { prn: '21070198765', seatno: '504327', season: 'October 2026' };
const request = (path, body) => new Request(`http://localhost:3000/api/${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

test('portal identifiers and PDF links are parsed from expected markup', () => {
  assert.deepEqual(parseExamIds(`<a onclick="viewrsltn(1234, 'siu')">View</a>`), {
    mrkexmid: '1234', siudbnm: 'siu',
  });
  assert.deepEqual(parseExamIds('<a onclick="viewrsltn(1234, &#39;siu&#39;)">View</a>'), {
    mrkexmid: '1234', siudbnm: 'siu',
  });
  assert.equal(parsePdfUrl('<a href="../../result/test.pdf">Download</a>').href,
    'https://siuexam.siu.edu.in/result/test.pdf');
  assert.throws(() => parsePdfUrl('<a href="https://elsewhere.example/test.pdf">Download</a>'));
});

test('lookup sends OTP and verification streams the result PDF', async () => {
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    calls.push(url);
    if (url.pathname.endsWith('/DspSeatnum')) {
      return new Response('<a onclick="viewrsltn(1234, \'siu\')">View</a>');
    }
    if (url.pathname.endsWith('/genotp')) return new Response('sent');
    if (url.pathname.endsWith('/viewrsltnw')) {
      assert.equal(url.searchParams.get('otp'), '012345');
      return new Response('<a href="../../results/marks.pdf">PDF</a>');
    }
    if (url.pathname === '/results/marks.pdf') return new Response('%PDF-1.4 test');
    throw new Error(`Unexpected URL: ${url}`);
  };

  const sent = await lookup.fetch(request('lookup', details));
  assert.equal(sent.status, 200);
  const downloaded = await verify.fetch(request('verify', { ...details, otp: '012345' }));
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get('Content-Type'), 'application/pdf');
  assert.equal(await downloaded.text(), '%PDF-1.4 test');
  assert.deepEqual(calls.map((url) => url.pathname), [
    '/rsstd/DspSeatnum', '/rsstd/genotp', '/rsstd/DspSeatnum',
    '/rsstd/viewrsltnw', '/results/marks.pdf',
  ]);
});

test('incorrect OTP never requests a PDF', async () => {
  const calls = [];
  globalThis.fetch = async (input) => {
    const path = new URL(input).pathname;
    calls.push(path);
    if (path.endsWith('/DspSeatnum')) return new Response('<a onclick="viewrsltn(1234, \'siu\')">View</a>');
    if (path.endsWith('/viewrsltnw')) return new Response('Invalid OTP');
    throw new Error('PDF should not be requested');
  };
  const response = await verify.fetch(request('verify', { ...details, otp: '999999' }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Invalid OTP/);
  assert.equal(calls.length, 2);
});
