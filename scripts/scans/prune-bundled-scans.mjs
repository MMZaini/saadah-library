#!/usr/bin/env node
// Runs in `prebuild`. On Vercel, drops public/pdfs from the build container when
// the scan host already serves the same files, so a deployment no longer stores
// its own ~1 GB copy. next.config.ts then sees the folder is gone and points
// /pdfs/* at the host. In every other case the PDFs are bundled as before, so a
// missing, protected or out-of-date host can never take the scans offline.
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { hostHasCurrentScans, normalizeOrigin, PDF_DIR, REPO_ROOT } from './scan-host.mjs'

export async function pruneBundledScans({ env = process.env, root = REPO_ROOT } = {}) {
  // Only ever delete inside a Vercel build container, never a working copy.
  if (env.VERCEL !== '1' || !env.CI) return 'not-vercel'

  const origin = normalizeOrigin(env.SCAN_PDF_ORIGIN)
  if (!origin) {
    console.warn('[scans] SCAN_PDF_ORIGIN is not set: bundling ~1 GB of PDFs in this deployment.')
    return 'no-origin'
  }
  if (!(await hostHasCurrentScans(origin, root))) {
    console.warn(
      `[scans] ${origin} does not serve this commit's PDFs (yet): bundling them in this deployment.`,
    )
    return 'host-not-current'
  }

  await fs.rm(path.join(root, PDF_DIR), { recursive: true, force: true })
  console.log(`[scans] PDFs are served by ${origin}; left out of this deployment.`)
  return 'pruned'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await pruneBundledScans()
}
