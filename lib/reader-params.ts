// URL-segment parsing shared by the chapter and hadith reading routes.

import {
  getBookConfig,
  getBookIdFromUrlSlug,
  getBookUrlSlug,
  type BookConfig,
} from './books-config'

type Segment = string | string[] | undefined

/**
 * Parses a whole-number URL segment, or returns null for anything else ("12abc",
 * "-1", "1.5"). parseInt would accept "12abc" as 12 and turn "abc" into NaN,
 * which used to leave pages on a spinner forever.
 */
function parseWholeNumber(value: Segment, min: number): number | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null
  const n = Number(value)
  return Number.isSafeInteger(n) && n >= min ? n : null
}

/** Hadith ids and volume numbers start at 1. */
export const parsePositiveId = (value: Segment) => parseWholeNumber(value, 1)

/** Chapter ids start at 0 (a few chapters in the dataset are numbered 0). */
export const parseChapterId = (value: Segment) => parseWholeNumber(value, 0)

/** Category ids are numeric strings; kept as strings to match the dataset. */
export function parseCategoryId(value: Segment): string | null {
  return typeof value === 'string' && /^\d+$/.test(value) ? value : null
}

/**
 * Resolves the runtime volume id for a `/volume/<n>` URL segment: the exact
 * volume id or its number. Returns null for a volume the book doesn't have,
 * so the page can say so instead of silently showing volume 1. A single-volume
 * book accepts any volume segment and resolves to itself.
 */
export function resolveVolumeBookId(bookId: string, volumeParam: Segment): string | null {
  const config = getBookConfig(bookId)
  if (!config) return null
  if (!config.hasMultipleVolumes || !config.volumes?.length) return config.bookId
  if (typeof volumeParam !== 'string') return null

  const byExact = config.volumes.find((volumeId) => volumeId === volumeParam)
  if (byExact) return byExact

  const volumeNumber = parsePositiveId(volumeParam)
  if (volumeNumber === null) return null
  return config.volumes.find((volumeId) => volumeId.includes(`-Volume-${volumeNumber}-`)) ?? null
}

export interface BookRoute {
  /** The id the slug maps to — for a multi-volume book, the volume a bare slug points at. */
  bookId: string
  config: BookConfig
  /** Display name (disambiguated, e.g. "Al-Amālī (Mufīd)"). */
  title: string
  /** Unprefixed library path of the book's page. */
  path: string
}

/** Resolves a book URL slug (any case), or null for a book the library doesn't have. */
export function resolveBookRoute(bookSlug: Segment): BookRoute | null {
  if (typeof bookSlug !== 'string' || !bookSlug) return null
  // Al-Kāfi has its own static route segment rather than a URL-map entry.
  const bookId = bookSlug.toLowerCase() === 'al-kafi' ? 'Al-Kafi' : getBookIdFromUrlSlug(bookSlug)
  const config = getBookConfig(bookId)
  if (!config) return null
  return {
    bookId,
    config,
    title: config.englishName,
    path: `/${getBookUrlSlug(config.bookId)}`,
  }
}

/** The number in a runtime volume id ("Al-Kafi-Volume-3-Kulayni" → 3), if it has one. */
export function volumeNumberOf(volumeId: string): number | null {
  const match = /-Volume-(\d+)-/.exec(volumeId)
  return match ? Number(match[1]) : null
}
