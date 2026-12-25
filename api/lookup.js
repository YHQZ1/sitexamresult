import { jsonError, readJson, sendOtp, validateDetails } from '../lib/siu.js';

export default {
  async fetch(request) {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    try {
      const details = validateDetails(await readJson(request));
      await sendOtp(details);
      return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      return jsonError(error);
    }
  },
};
