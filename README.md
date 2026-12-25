# SIT Result Checker

A small HTML site with Vercel Functions for SIT result lookup. The site sends an OTP using the Symbiosis exam portal, verifies an OTP entered by the student, and downloads the result PDF. It does not store PRNs, OTPs, or result PDFs.

## Run locally

Install the [Vercel CLI](https://vercel.com/docs/cli) if needed, then run:

```bash
vercel dev --local
```

Open the local URL the CLI prints (usually `http://localhost:3000`). The `--local` option tests without linking a Vercel project. `npm test` runs the mocked request-flow tests without contacting SIU.

To deploy later, import this repository into Vercel with **Framework Preset: Other** and the project root as the root directory. The root HTML/CSS/JS files are static; `/api/lookup` and `/api/verify` are server-side Vercel Functions. No database or environment variables are required.

The result lookup depends on SIU's portal HTML and endpoints, which can change. Actual OTP delivery and PDF download need a manual end-to-end check against the live portal. The PDF is streamed from the function, and responses are marked `no-store`.
