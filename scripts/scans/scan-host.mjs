// Shared helpers for hosting the scanned-book PDFs (public/pdfs, ~1 GB) apart
// from the app. See "Scanned PDFs" in README.md for why and how.
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const PDF_DIR = 'public/pdfs'
// Part of the fingerprint so that changing the host's headers redeploys it too.
export const HOST_CONFIG = 'scans-host/vercel.json'
export const VERSION_FILE = 'version.txt'

async function hashFile(filePath) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(filePath)) hash.update(chunk)
  return hash.digest('hex')
}

/** Content hash of every scanned PDF (path + bytes) and the host's config. */
export async function fingerprintScans(root = REPO_ROOT) {
  const entries = await fs.readdir(path.join(root, PDF_DIR), {
    recursive: true,
    withFileTypes: true,
  })
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, '/'),
    )
  const hash = createHash('sha256')
  for (const file of [...files, HOST_CONFIG].sort()) {
    hash.update(`${file}\0${await hashFile(path.join(root, file))}\n`)
  }
  return hash.digest('hex')
}

export function normalizeOrigin(value) {
  return (value ?? '').trim().replace(/\/+$/, '')
}

/** True only if the live scan host serves exactly the PDFs in this checkout. */
export async function hostHasCurrentScans(origin, root = REPO_ROOT) {
  const url = `${normalizeOrigin(origin)}/${VERSION_FILE}`
  try {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
    if (!res.ok) {
      console.warn(`[scans] ${url} answered ${res.status}`)
      return false
    }
    return (await res.text()).trim() === (await fingerprintScans(root))
  } catch (err) {
    console.warn(`[scans] could not check ${url}: ${err instanceof Error ? err.message : err}`)
    return false
  }
}
