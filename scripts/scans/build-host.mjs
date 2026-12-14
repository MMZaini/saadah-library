#!/usr/bin/env node
// Build step of the scan-host Vercel project: publishes public/pdfs unchanged,
// plus the fingerprint other builds compare against.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fingerprintScans, PDF_DIR, REPO_ROOT, VERSION_FILE } from './scan-host.mjs'

const dist = path.join(REPO_ROOT, 'scans-host', 'dist')
await fs.rm(dist, { recursive: true, force: true })
await fs.cp(path.join(REPO_ROOT, PDF_DIR), path.join(dist, 'pdfs'), { recursive: true })
const version = await fingerprintScans()
await fs.writeFile(path.join(dist, VERSION_FILE), `${version}\n`)
console.log(`[scans] host output ready (${version})`)
