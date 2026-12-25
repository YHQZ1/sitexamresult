import { getResult, jsonError, readJson, validateDetails } from '../lib/siu.js';

export default {
  async fetch(request) {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    try {
      const input = await readJson(request);
      const details = validateDetails(input);
      const otp = typeof input.otp === 'string' ? input.otp.trim() : '';
      if (!/^\d{6}$/.test(otp)) throw new TypeError('Enter the six-digit OTP you received.');

      const pdf = await getResult(details, otp);
      if (!pdf) {
        return Response.json({ error: 'Invalid OTP, or the result is not available yet.' }, {
          status: 400, headers: { 'Cache-Control': 'no-store' },
        });
      }
      return new Response(pdf.body, {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="result-${details.seatno.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch (error) {
      return jsonError(error);
    }
  },
};
