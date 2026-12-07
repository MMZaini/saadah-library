// Server-only: rasterize a single PDF page to a WebP buffer for the on-demand
// `/api/scan-page` route. Runs in the Node.js runtime (native `@napi-rs/canvas`).
//
// Why this exists: large JBIG2 scans can't be rendered by client pdf.js on mobile
// (see [[narrators-pdf-mobile-white]]). Rendering them once on the server and
// letting the CDN cache the immutable result gives phones a plain <img> that
// always paints. The big PDFs stay static assets (never bundled into the function —
// they exceed the size limit); the function fetches each volume's PDF over HTTP and
// caches the parsed document so adjacent pages don't re-fetch it.
import 'server-only'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createCanvas, DOMMatrix, Path2D, ImageData } from '@napi-rs/canvas'

// pdf.js expects a few DOM globals; @napi-rs/canvas provides compatible ones.
const g = globalThis as Record<string, unknown>
g.DOMMatrix ??= DOMMatrix
g.Path2D ??= Path2D
g.ImageData ??= ImageData

type PdfjsModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs')
type PdfLoadingTask = ReturnType<PdfjsModule['getDocument']>
type PDFDocumentProxy = Awaited<PdfLoadingTask['promise']>

let pdfjsPromise: Promise<PdfjsModule> | null = null
function getPdfjs(): Promise<PdfjsModule> {
  // Loaded lazily so the heavy module is only pulled in when a page is requested.
  pdfjsPromise ??= import('pdfjs-dist/legacy/build/pdf.mjs')
  return pdfjsPromise
}

/**
 * The requested page does not exist in the PDF. Callers must not cache this
 * like a rendered page: clamping it to the last page and serving that under an
 * immutable URL would pin the wrong image for the out-of-range URL forever.
 */
export class ScanPageNotFoundError extends Error {
  readonly page: number
  readonly numPages: number

  constructor(page: number, numPages: number) {
    super(`Page ${page} is out of range (PDF has ${numPages} pages)`)
    this.name = 'ScanPageNotFoundError'
    this.page = page
    this.numPages = numPages
  }
}

export interface RasterizeOptions {
  /** Absolute URL of the source PDF (a same-origin static asset). */
  pdfUrl: string
  /** 1-based page number. */
  page: number
  /** Target image width in pixels. */
  width: number
}

// pdf.js' Node asset loader resolves the JBIG2 decoder via the ESM loader, which
// only accepts file:// URLs (trailing slash). `require.resolve` can't be used (the
// bundler rewrites it to a numeric module id), so we locate pdf.js' bundled
// `wasm/` (+ cmaps/standard_fonts) by probing the paths where the traced files land
// at runtime. These are force-included via next.config `outputFileTracingIncludes`.
const safeExists = (p: string): boolean => {
  try {
    return fs.existsSync(p)
  } catch {
    return false
  }
}

// `public/pdf` is preferred: copy-pdf-assets writes a `{"type":"module"}` marker
// into its `wasm/` dir so the decoders load as ESM on every Node version. The
// raw `node_modules/pdfjs-dist` has no such marker, so its `.js` decoders fail to
// import on Vercel's Node ("Cannot use 'import.meta' outside a module").
function assetCandidates(): string[] {
  const cwd = process.cwd()
  return [
    path.join(cwd, 'public', 'pdf'),
    path.join(cwd, '..', 'public', 'pdf'),
    path.join(cwd, 'node_modules', 'pdfjs-dist'),
    path.join(cwd, '..', 'node_modules', 'pdfjs-dist'),
  ]
}

const hasDecoder = (c: string): boolean =>
  safeExists(path.join(c, 'wasm', 'jbig2_nowasm_fallback.js'))
const hasEsmMarker = (c: string): boolean => safeExists(path.join(c, 'wasm', 'package.json'))

let cachedAssetDir: string | null = null
function pdfjsAssetDir(): string {
  if (cachedAssetDir) return cachedAssetDir
  const cands = assetCandidates()
  cachedAssetDir =
    cands.find((c) => hasDecoder(c) && hasEsmMarker(c)) ?? cands.find(hasDecoder) ?? cands[0]
  return cachedAssetDir
}

function fileDirUrl(...segments: string[]): string {
  return pathToFileURL(path.join(...segments) + path.sep).href
}

/** Diagnostics for `?debug=1`: confirms the decoder file is present AND importable. */
export async function getAssetDiagnostics(): Promise<Record<string, unknown>> {
  const candidates = assetCandidates().map((c) => ({
    dir: c,
    fallback: hasDecoder(c),
    wasm: safeExists(path.join(c, 'wasm', 'jbig2.wasm')),
    esmMarker: hasEsmMarker(c),
  }))
  const chosen = pdfjsAssetDir()
  const fbUrl = pathToFileURL(path.join(chosen, 'wasm', 'jbig2_nowasm_fallback.js')).href
  let importTest: string
  try {
    // Mirrors how pdf.js loads the JS decoder in Node; webpackIgnore keeps the
    // bundler from trying to resolve the runtime file:// URL at build time.
    await import(/* webpackIgnore: true */ fbUrl)
    importTest = 'ok'
  } catch (err) {
    importTest = err instanceof Error ? `${err.name}: ${err.message}` : String(err)
  }
  return { cwd: process.cwd(), chosen, fbUrl, importTest, candidates }
}

interface DocEntry {
  taskPromise: Promise<PdfLoadingTask>
  doc: Promise<PDFDocumentProxy>
  used: number
  /** Requests currently using this document; it is never destroyed while > 0. */
  refs: number
}

// Keep a couple of parsed documents warm so adjacent-page requests (a narrator
// range, a scan selection) don't re-fetch + re-parse the whole PDF each time.
// The cap is soft: documents still in use are never evicted, so the cache can
// briefly exceed it and shrinks back as requests finish.
const MAX_DOCS = 3
const docCache = new Map<string, DocEntry>()

// Small LRU of finished page images for repeat hits inside a warm instance
// (the CDN handles cross-request caching; this just avoids redundant decodes).
const MAX_PAGE_CACHE = 48
const pageCache = new Map<string, Buffer>()

// Page decodes (a full-resolution scan bitmap + its canvas each) allowed at
// once per instance; further requests wait their turn instead of all decoding
// together and exhausting memory.
const MAX_CONCURRENT_RENDERS = 2
let activeRenders = 0
const renderQueue: (() => void)[] = []

async function withRenderSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeRenders < MAX_CONCURRENT_RENDERS) {
    activeRenders++
  } else {
    // The finishing render hands its slot straight over (activeRenders unchanged).
    await new Promise<void>((resolve) => renderQueue.push(resolve))
  }
  try {
    return await task()
  } finally {
    const next = renderQueue.shift()
    if (next) next()
    else activeRenders--
  }
}

function destroyEntry(entry: DocEntry): void {
  entry.taskPromise.then((task) => task.destroy()).catch(() => {})
}

/** Evicts least-recently-used idle documents while the cache is over budget. */
function evictIdleDocuments(): void {
  while (docCache.size > MAX_DOCS) {
    let oldestKey: string | null = null
    let oldest = Infinity
    for (const [key, entry] of docCache) {
      if (entry.refs === 0 && entry.used < oldest) {
        oldest = entry.used
        oldestKey = key
      }
    }
    if (oldestKey === null) return // everything is in use; retried on release
    const evicted = docCache.get(oldestKey)!
    docCache.delete(oldestKey)
    destroyEntry(evicted)
  }
}

/** Takes a reference on the (possibly still loading) document; release it when done. */
function acquireDocument(pdfUrl: string): DocEntry {
  let entry = docCache.get(pdfUrl)
  if (!entry) {
    const taskPromise = startDocumentLoad(pdfUrl)
    entry = { taskPromise, doc: taskPromise.then((task) => task.promise), used: 0, refs: 0 }
    docCache.set(pdfUrl, entry)
  }
  entry.refs++
  entry.used = Date.now()
  return entry
}

function releaseDocument(entry: DocEntry): void {
  entry.refs--
  entry.used = Date.now()
  evictIdleDocuments()
}

/** Runs `run` with the parsed document, which stays alive (unevicted) until it settles. */
async function withDocument<T>(
  pdfUrl: string,
  run: (doc: PDFDocumentProxy) => Promise<T>,
): Promise<T> {
  // Synchronous, before any await, so no concurrent request can evict it first.
  const entry = acquireDocument(pdfUrl)
  try {
    let doc: PDFDocumentProxy
    try {
      doc = await entry.doc
    } catch (err) {
      // Forget the failed load so the next request retries it — unless a newer
      // entry already replaced it.
      if (docCache.get(pdfUrl) === entry) {
        docCache.delete(pdfUrl)
        destroyEntry(entry)
      }
      throw err
    }
    return await run(doc)
  } finally {
    releaseDocument(entry)
  }
}

function startDocumentLoad(pdfUrl: string): Promise<PdfLoadingTask> {
  return (async () => {
    // `redirect: 'follow'` lets an apex→www production redirect resolve; the timeout
    // stops a stuck fetch from holding the function open until the platform kills it.
    const res = await fetch(pdfUrl, { redirect: 'follow', signal: AbortSignal.timeout(20000) })
    if (!res.ok) throw new Error(`Failed to fetch PDF (${res.status}) from ${pdfUrl}`)
    const data = new Uint8Array(await res.arrayBuffer())
    const pdfjs = await getPdfjs()
    const assetDir = pdfjsAssetDir()
    return pdfjs.getDocument({
      data,
      cMapUrl: fileDirUrl(assetDir, 'cmaps'),
      cMapPacked: true,
      standardFontDataUrl: fileDirUrl(assetDir, 'standard_fonts'),
      wasmUrl: fileDirUrl(assetDir, 'wasm'),
      isOffscreenCanvasSupported: false,
    })
  })()
}

function getCachedPage(cacheKey: string): Buffer | undefined {
  const hit = pageCache.get(cacheKey)
  if (hit) {
    // Refresh LRU position.
    pageCache.delete(cacheKey)
    pageCache.set(cacheKey, hit)
  }
  return hit
}

export async function rasterizePageToWebp({
  pdfUrl,
  page,
  width,
}: RasterizeOptions): Promise<Buffer> {
  const cacheKey = `${pdfUrl}|${page}|${width}`
  const hit = getCachedPage(cacheKey)
  if (hit) return hit

  return withDocument(pdfUrl, async (doc) => {
    const pageNum = Math.max(1, Math.floor(page))
    if (pageNum > doc.numPages) throw new ScanPageNotFoundError(pageNum, doc.numPages)

    return withRenderSlot(async () => {
      // Another request may have rendered this page while we waited for a slot.
      const rendered = getCachedPage(cacheKey)
      if (rendered) return rendered

      const pdfPage = await doc.getPage(pageNum)
      try {
        const base = pdfPage.getViewport({ scale: 1 })
        const scale = width / base.width
        const viewport = pdfPage.getViewport({ scale })
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
        const ctx = canvas.getContext('2d')
        // Pre-fill white so transparent scan margins never export black.
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        // @napi-rs/canvas is API-compatible with the browser canvas pdf.js expects.
        await pdfPage.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise
        const webp = await canvas.encode('webp', 82)

        pageCache.set(cacheKey, webp)
        if (pageCache.size > MAX_PAGE_CACHE) {
          const oldest = pageCache.keys().next().value
          if (oldest !== undefined) pageCache.delete(oldest)
        }
        return webp
      } finally {
        pdfPage.cleanup()
      }
    })
  })
}
