#!/usr/bin/env node
// Ignored Build Step of the scan-host Vercel project: exit 0 skips the build,
// exit 1 runs it. Every push triggers this project too, so without the skip each
// push would store another ~1 GB copy of unchanged PDFs.
import { hostHasCurrentScans, normalizeOrigin } from './scan-host.mjs'

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL
const origin = normalizeOrigin(process.env.SCAN_PDF_ORIGIN || (host && `https://${host}`))
const skip = Boolean(origin) && (await hostHasCurrentScans(origin))
console.log(skip ? '[scans] PDFs unchanged, skipping build.' : '[scans] PDFs changed, building.')
process.exitCode = skip ? 0 : 1
