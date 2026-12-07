// Client-side helper for fetching lightweight book structure metadata.
// Instead of downloading entire hadith payloads (2-36 MB), this fetches
// a structure-only summary (~5-50 KB) from the server-side API route.
//
// On app load the prefetchAllStructures() function is called in the
// background.  It pulls every book's structure in a single request and
// seeds IndexedDB so all subsequent book navigations are instant (zero
// network request).

import { cacheGet, cacheSet } from './hadith-cache'
import type { Hadith } from './api'
import { withBasePath } from './assets'

// ── Types ────────────────────────────────────────────────────────────────

/**
 * Chapters are keyed by an opaque string — `chapterInCategoryId` for a single
 * volume, `<volumeId>:<chapterInCategoryId>` in merged multi-volume
 * structures. Display `chapter`, never the key: chapter titles repeat within
 * a category in several books, which is why they can't be the key.
 */
export interface ChapterMeta {
  chapter: string
  chapterInCategoryId: number
  hadithCount: number
  /** Volume the chapter belongs to (set in generated structures). */
  bookId?: string
  volume?: number
}

export interface CategoryMeta {
  category: string
  categoryId: string
  chapters: Record<string, ChapterMeta>
  totalHadiths: number
}

export type BookStructureMap = Record<string, CategoryMeta>

interface BookStructureResponse {
  structure: BookStructureMap
  totalHadiths: number
  bookIds: string[]
}

interface AllStructuresResponse {
  structures: Record<
    string,
    {
      structure: BookStructureMap
      totalHadiths: number
      volumeIds: string[]
    }
  >
}

/**
 * Client-side fallback for when the structure API is unavailable: the same
 * category → chapter summary, built from full hadith records and keyed like
 * the generated structures (see ChapterMeta).
 */
export function buildStructureFromHadiths(
  hadiths: Pick<
    Hadith,
    'bookId' | 'volume' | 'category' | 'categoryId' | 'chapter' | 'chapterInCategoryId'
  >[],
): BookStructureMap {
  const multiVolume = new Set(hadiths.map((hadith) => hadith.bookId)).size > 1
  const structure: BookStructureMap = {}

  for (const hadith of hadiths) {
    const categoryKey = hadith.category || 'Uncategorized'
    const chapterId = hadith.chapterInCategoryId || 0
    const chapterKey = multiVolume ? `${hadith.bookId}:${chapterId}` : String(chapterId)

    const category = (structure[categoryKey] ??= {
      category: categoryKey,
      categoryId: hadith.categoryId || '',
      chapters: {},
      totalHadiths: 0,
    })
    const chapter = (category.chapters[chapterKey] ??= {
      chapter: hadith.chapter || 'No Chapter',
      chapterInCategoryId: chapterId,
      hadithCount: 0,
      bookId: hadith.bookId,
      volume: hadith.volume,
    })
    chapter.hadithCount++
    category.totalHadiths++
  }

  for (const category of Object.values(structure)) {
    category.chapters = Object.fromEntries(
      Object.entries(category.chapters).sort(
        ([, a], [, b]) => a.chapterInCategoryId - b.chapterInCategoryId,
      ),
    )
  }

  return structure
}

// ── Cache key helper ─────────────────────────────────────────────────────

const STRUCTURE_TTL = 24 * 60 * 60 * 1000 // 24 hours

// Bumped when the structure SHAPE changes without a new dataset version, so
// caches (IndexedDB entries, CDN responses for the unversioned API URLs)
// holding the old shape are bypassed. s2: chapters keyed by id, not title.
const STRUCTURE_SCHEMA = 's2'

let datasetVersionPromise: Promise<string> | null = null

async function getDatasetVersion(): Promise<string> {
  if (datasetVersionPromise) return datasetVersionPromise

  datasetVersionPromise = (async () => {
    try {
      const res = await fetch(withBasePath('/data/thaqalayn/current/manifest.json'))
      if (!res.ok) throw new Error(`manifest ${res.status}`)
      const manifest = (await res.json()) as { version?: string }
      return manifest.version || 'unknown'
    } catch {
      // Don't memoize a failure (e.g. offline for a moment): the next call
      // retries instead of keying every cache entry to 'unknown' all session.
      datasetVersionPromise = null
      return 'unknown'
    }
  })()

  return datasetVersionPromise
}

function structureCacheKey(bookIds: string[], version: string): string {
  return `book-structure:${version}:${STRUCTURE_SCHEMA}:${bookIds.slice().sort().join('|')}`
}

function seededCacheKey(version: string): string {
  return `book-structures-seeded:${version}:${STRUCTURE_SCHEMA}`
}

function cacheBuster(version: string): string {
  return `v=${encodeURIComponent(`${version}-${STRUCTURE_SCHEMA}`)}`
}

// ── Prefetch state ───────────────────────────────────────────────────────

let prefetchPromise: Promise<void> | null = null
let prefetchDone = false

/**
 * Prefetch ALL book structures in a single request and seed IndexedDB.
 * Safe to call multiple times — only the first invocation does work.
 * Designed to be called from a useEffect / requestIdleCallback on app load.
 */
export function prefetchAllStructures(): Promise<void> {
  if (prefetchDone) return Promise.resolve()
  if (prefetchPromise) return prefetchPromise

  prefetchPromise = _doPrefetch()
  return prefetchPromise
}

async function _doPrefetch(): Promise<void> {
  try {
    const version = await getDatasetVersion()
    // Already seeded (within the TTL) by an earlier visit: the ~3 MB download
    // would only rewrite identical entries.
    if (version !== 'unknown' && (await cacheGet(seededCacheKey(version)))) {
      prefetchDone = true
      return
    }

    const res = await fetch(withBasePath(`/api/all-book-structures?${cacheBuster(version)}`))
    if (!res.ok) return

    const data: AllStructuresResponse = await res.json()
    if (!data.structures) return

    // Store every entry in IndexedDB with the correct cache key
    const storeOps: Promise<void>[] = []

    for (const [entryKey, entry] of Object.entries(data.structures)) {
      if (!entry.structure) continue

      // Determine the client cache key
      let cacheKeyStr: string
      if (entryKey.startsWith('__merged__:')) {
        // Multi-volume aggregate — key encodes the sorted volume IDs
        const sortedIds = entryKey.replace('__merged__:', '').split('|')
        cacheKeyStr = structureCacheKey(sortedIds, version)
      } else {
        // Single volume
        cacheKeyStr = structureCacheKey([entryKey], version)
      }

      storeOps.push(cacheSet(cacheKeyStr, entry.structure, STRUCTURE_TTL))
    }

    await Promise.all(storeOps)
    if (version !== 'unknown') await cacheSet(seededCacheKey(version), true, STRUCTURE_TTL)
    prefetchDone = true
  } catch {
    // Non-critical — components will fall back to on-demand fetch
  }
}

// ── Public API ───────────────────────────────────────────────────────────

/**
 * Fetch the chapter/category structure for a single book (or volume).
 * Returns the same shape that the old client-side summary-building code produced.
 *
 * Falls back to null on error so callers can degrade gracefully.
 */
export async function fetchBookStructure(bookId: string): Promise<BookStructureMap | null> {
  const version = await getDatasetVersion()
  const key = structureCacheKey([bookId], version)

  // Check client cache first (IndexedDB + memory)
  const cached = await cacheGet(key)
  if (cached && typeof cached === 'object' && !Array.isArray(cached)) {
    return cached as BookStructureMap
  }

  try {
    const res = await fetch(
      withBasePath(`/api/book-structure/${encodeURIComponent(bookId)}?${cacheBuster(version)}`),
    )
    if (!res.ok) return null

    const data: BookStructureResponse = await res.json()
    if (!data.structure) return null

    // Persist in client cache
    await cacheSet(key, data.structure, STRUCTURE_TTL)

    return data.structure
  } catch {
    return null
  }
}

/**
 * Fetch the aggregated structure across multiple volumes.
 * Used for the "All Volumes" option on multi-volume books.
 */
export async function fetchMultiVolumeStructure(
  volumeIds: string[],
): Promise<BookStructureMap | null> {
  if (!volumeIds.length) return null

  const version = await getDatasetVersion()
  const key = structureCacheKey(volumeIds, version)

  const cached = await cacheGet(key)
  if (cached && typeof cached === 'object' && !Array.isArray(cached)) {
    return cached as BookStructureMap
  }

  try {
    // Use the first volume's ID as the route param and the rest as a query param
    const primary = volumeIds[0]
    const allVolumes = volumeIds.join(',')
    const res = await fetch(
      withBasePath(
        `/api/book-structure/${encodeURIComponent(primary)}?volumes=${encodeURIComponent(allVolumes)}&${cacheBuster(version)}`,
      ),
    )
    if (!res.ok) return null

    const data: BookStructureResponse = await res.json()
    if (!data.structure) return null

    await cacheSet(key, data.structure, STRUCTURE_TTL)

    return data.structure
  } catch {
    return null
  }
}
