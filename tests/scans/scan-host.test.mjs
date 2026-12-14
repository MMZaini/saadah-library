// The build step that keeps ~1 GB of scanned PDFs out of each deployment. It
// deletes files, so these tests pin when it may — and may not — do that.
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pruneBundledScans } from '../../scripts/scans/prune-bundled-scans.mjs'
import { fingerprintScans } from '../../scripts/scans/scan-host.mjs'

const VERCEL_ENV = { VERCEL: '1', CI: '1', SCAN_PDF_ORIGIN: 'https://scans.example/' }

let root
let pdfs

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'scan-host-'))
  pdfs = join(root, 'public', 'pdfs')
  await mkdir(join(pdfs, 'books'), { recursive: true })
  await mkdir(join(root, 'scans-host'))
  await writeFile(join(pdfs, 'books', 'a.pdf'), '%PDF-a')
  await writeFile(join(pdfs, 'books', 'b.pdf'), '%PDF-b')
  await writeFile(join(root, 'scans-host', 'vercel.json'), '{}')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await rm(root, { recursive: true, force: true })
})

function stubHost(respond) {
  const fetchMock = vi.fn(async () => respond())
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('scan fingerprint', () => {
  it('changes when a PDF is edited, renamed or added, or the host config changes', async () => {
    const seen = [await fingerprintScans(root)]
    expect(await fingerprintScans(root)).toBe(seen[0])

    await writeFile(join(pdfs, 'books', 'a.pdf'), '%PDF-A')
    seen.push(await fingerprintScans(root))
    await rm(join(pdfs, 'books', 'b.pdf'))
    await writeFile(join(pdfs, 'books', 'c.pdf'), '%PDF-b')
    seen.push(await fingerprintScans(root))
    await writeFile(join(pdfs, 'books', 'd.pdf'), '%PDF-d')
    seen.push(await fingerprintScans(root))
    await writeFile(join(root, 'scans-host', 'vercel.json'), '{"headers":[]}')
    seen.push(await fingerprintScans(root))

    expect(new Set(seen).size).toBe(seen.length)
  })
})

describe('pruning bundled scans', () => {
  it('drops the PDFs on Vercel when the host serves the same files', async () => {
    const version = await fingerprintScans(root)
    const fetchMock = stubHost(() => new Response(`${version}\n`))
    expect(await pruneBundledScans({ env: VERCEL_ENV, root })).toBe('pruned')
    expect(fetchMock.mock.calls[0][0]).toBe('https://scans.example/version.txt')
    expect(existsSync(pdfs)).toBe(false)
  })

  it('never deletes outside a Vercel build', async () => {
    const version = await fingerprintScans(root)
    stubHost(() => new Response(version))
    for (const env of [
      { SCAN_PDF_ORIGIN: VERCEL_ENV.SCAN_PDF_ORIGIN },
      { ...VERCEL_ENV, VERCEL: undefined },
      { ...VERCEL_ENV, CI: undefined },
    ]) {
      expect(await pruneBundledScans({ env, root })).toBe('not-vercel')
    }
    expect(existsSync(join(pdfs, 'books', 'a.pdf'))).toBe(true)
  })

  it('keeps bundling when no host is configured', async () => {
    const env = { ...VERCEL_ENV, SCAN_PDF_ORIGIN: undefined }
    expect(await pruneBundledScans({ env, root })).toBe('no-origin')
    expect(existsSync(join(pdfs, 'books', 'a.pdf'))).toBe(true)
  })

  it.each([
    ['out of date', () => new Response('another-version')],
    ['behind deployment protection', () => new Response('Login', { status: 401 })],
    ['missing', () => new Response('Not found', { status: 404 })],
    [
      'unreachable',
      () => {
        throw new TypeError('fetch failed')
      },
    ],
  ])('keeps bundling when the host is %s', async (_label, respond) => {
    stubHost(respond)
    expect(await pruneBundledScans({ env: VERCEL_ENV, root })).toBe('host-not-current')
    expect(existsSync(join(pdfs, 'books', 'a.pdf'))).toBe(true)
  })
})
