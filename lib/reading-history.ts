'use client'

// Tiny localStorage-backed "continue reading" store. Chapter pages record a
// visit on load; the homepage surfaces the most recent entries — the latest
// chapter of each of the last few books read, so reading several chapters of
// one book doesn't push every other book out.

export interface ReadingHistoryEntry {
  /** Library-relative path (no basePath), e.g. /al-kafi/volume/1/chapter/2/1 */
  path: string
  bookTitle: string
  chapter: string
  timestamp: number
}

const STORAGE_KEY = 'saadah-reading-history'
const MAX_ENTRIES = 3

/** The book a library path belongs to: its first segment (`/al-kafi/volume/1/…` → `al-kafi`). */
function bookKeyForPath(path: string): string {
  return path.split('/').find(Boolean)?.toLowerCase() ?? path
}

/** Newest first, at most one entry (the most recent) per book, capped at MAX_ENTRIES. */
export function latestChapterPerBook(entries: ReadingHistoryEntry[]): ReadingHistoryEntry[] {
  const seen = new Set<string>()
  return [...entries]
    .sort((a, b) => b.timestamp - a.timestamp)
    .filter((entry) => {
      const key = bookKeyForPath(entry.path)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, MAX_ENTRIES)
}

function readStoredEntries(): ReadingHistoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as ReadingHistoryEntry[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (entry) =>
        typeof entry?.path === 'string' &&
        typeof entry?.bookTitle === 'string' &&
        typeof entry?.chapter === 'string' &&
        typeof entry?.timestamp === 'number',
    )
  } catch {
    return []
  }
}

export function getReadingHistory(): ReadingHistoryEntry[] {
  if (typeof window === 'undefined') return []
  // Also collapses histories saved before the one-entry-per-book rule.
  return latestChapterPerBook(readStoredEntries())
}

export function recordChapterVisit(entry: Omit<ReadingHistoryEntry, 'timestamp'>): void {
  if (typeof window === 'undefined' || !entry.path) return
  try {
    const next = latestChapterPerBook([
      { ...entry, timestamp: Date.now() },
      ...readStoredEntries().filter((existing) => existing.path !== entry.path),
    ])
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Best-effort — never let history-keeping break reading.
  }
}
