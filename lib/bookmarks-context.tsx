'use client'

import { createContext, useContext, useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { Hadith } from './api'
import { stripArabicFootnoteMarkers, stripEnglishFootnoteMarkers } from './footnote-markers'
import { isQuotaExceededError } from './utils'

// Check localStorage availability
const isLocalStorageAvailable = () => {
  try {
    if (typeof window === 'undefined') return false
    const test = '__localStorage_test__'
    localStorage.setItem(test, test)
    localStorage.removeItem(test)
    return true
  } catch {
    return false
  }
}

// Minimal bookmark data for efficient storage
export interface BookmarkData {
  id: number
  bookId: string
  book: string
  category: string
  chapter: string
  volume?: number
  timestamp: number
  // Store a preview of the text for quick display
  preview: string
  arabicPreview?: string
  // User notes for this bookmark
  notes?: string
}

export interface ImportBookmarksResult {
  /** Entries actually kept in the list (after validation, de-duplication and the cap). */
  imported: number
  /** Entries skipped because the same hadith was already bookmarked. */
  duplicates: number
  /** Entries skipped because they were malformed. */
  invalid: number
  /** Bookmarks (imported or existing, oldest first) evicted to stay within MAX_BOOKMARKS. */
  dropped: number
}

type BookmarksContextType = {
  bookmarks: BookmarkData[]
  addBookmark: (hadith: Hadith) => void
  removeBookmark: (bookId: string, hadithId: number) => void
  updateBookmarkNotes: (bookId: string, hadithId: number, notes: string) => void
  importBookmarks: (bookmarks: unknown[]) => ImportBookmarksResult
  isBookmarked: (bookId: string, hadithId: number) => boolean
  bookmarkCount: number
  isHydrated: boolean
}

const BookmarksContext = createContext<BookmarksContextType | null>(null)

const STORAGE_KEY = 'bookmarkedHadiths'
const MAX_BOOKMARKS = 1000 // Limit to prevent localStorage bloat
const MAX_PREVIEW_LENGTH = 200 // Preview text length

const bookmarkKey = (bookmark: Pick<BookmarkData, 'bookId' | 'id'>) =>
  `${bookmark.bookId}::${bookmark.id}`

const optionalString = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined

/**
 * Whitelist and coerce one stored / imported entry. Returns null when the entry
 * can't identify a hadith; optional fields of the wrong type are dropped rather
 * than kept (a stray `{}` in `preview` or `notes` would otherwise crash rendering).
 * Storage and import files are untrusted, so every field is validated here.
 */
function sanitizeBookmark(value: unknown): BookmarkData | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>

  if (typeof raw.id !== 'number' || !Number.isFinite(raw.id)) return null
  if (typeof raw.bookId !== 'string' || !raw.bookId) return null
  if (typeof raw.book !== 'string') return null

  const category = typeof raw.category === 'string' ? raw.category : ''
  const chapter = typeof raw.chapter === 'string' ? raw.chapter : ''

  const bookmark: BookmarkData = {
    id: raw.id,
    bookId: raw.bookId,
    book: raw.book,
    category,
    chapter,
    timestamp:
      typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp) && raw.timestamp > 0
        ? raw.timestamp
        : Date.now(),
    preview: optionalString(raw.preview) ?? `${raw.book} - ${chapter}`,
  }
  if (typeof raw.volume === 'number' && Number.isFinite(raw.volume)) bookmark.volume = raw.volume
  const arabicPreview = optionalString(raw.arabicPreview)
  if (arabicPreview) bookmark.arabicPreview = arabicPreview
  const notes = optionalString(raw.notes)
  if (notes) bookmark.notes = notes
  return bookmark
}

export function BookmarksProvider({ children }: { children: React.ReactNode }) {
  const [bookmarks, setBookmarks] = useState<BookmarkData[]>([])
  // Latest list, for work that must return a result synchronously (import).
  const bookmarksRef = useRef(bookmarks)
  useEffect(() => {
    bookmarksRef.current = bookmarks
  }, [bookmarks])
  const [isHydrated, setIsHydrated] = useState(false)

  // Load bookmarks from localStorage on mount
  useEffect(() => {
    setIsHydrated(true)

    if (!isLocalStorageAvailable()) {
      return
    }

    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed: unknown = JSON.parse(saved)
        if (!Array.isArray(parsed)) throw new Error('Saved bookmarks are not a list')

        // Keep every valid entry (dropping bad ones individually), de-duplicate,
        // and sort by timestamp (newest first).
        const seen = new Set<string>()
        const validBookmarks: BookmarkData[] = []
        for (const entry of parsed) {
          const bookmark = sanitizeBookmark(entry)
          if (!bookmark || seen.has(bookmarkKey(bookmark))) continue
          seen.add(bookmarkKey(bookmark))
          validBookmarks.push(bookmark)
        }
        validBookmarks.sort((a, b) => b.timestamp - a.timestamp)
        if (validBookmarks.length < parsed.length) {
          console.warn(
            `Ignored ${parsed.length - validBookmarks.length} invalid or duplicate saved bookmark(s).`,
          )
        }

        setBookmarks(validBookmarks)
      }
    } catch (error) {
      console.error('Failed to load bookmarks from localStorage:', error)
      // Clear corrupted data
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {}
    }
  }, [])

  // Save bookmarks to localStorage whenever they change
  useEffect(() => {
    if (!isHydrated || !isLocalStorageAvailable()) {
      return
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bookmarks))
    } catch (error) {
      console.error('Failed to save bookmarks to localStorage:', error)

      // Never discard the user's bookmarks or notes to make room: keep them in
      // memory (and exportable) and just report that they aren't persisted.
      if (isQuotaExceededError(error)) {
        console.warn(
          'Browser storage is full; bookmarks and notes are kept for this session but not saved. Export them to avoid losing them.',
        )
      }
    }
  }, [bookmarks, isHydrated])

  const addBookmark = useCallback((hadith: Hadith) => {
    setBookmarks((prev) => {
      // Check if already bookmarked (by bookId and id)
      if (prev.some((bookmark) => bookmark.id === hadith.id && bookmark.bookId === hadith.bookId)) {
        return prev
      }

      // Create bookmark data with preview text, footnote markers removed so
      // the stored previews match what HadithCard displays.
      const englishText = stripEnglishFootnoteMarkers(
        hadith.englishText || hadith.thaqalaynMatn || '',
      )
      const arabicText = stripArabicFootnoteMarkers(hadith.arabicText || '')

      const newBookmark: BookmarkData = {
        id: hadith.id,
        bookId: hadith.bookId,
        book: hadith.book,
        category: hadith.category,
        chapter: hadith.chapter,
        volume: hadith.volume,
        timestamp: Date.now(),
        preview:
          englishText.slice(0, MAX_PREVIEW_LENGTH) +
          (englishText.length > MAX_PREVIEW_LENGTH ? '...' : ''),
        arabicPreview: arabicText
          ? arabicText.slice(0, MAX_PREVIEW_LENGTH) +
            (arabicText.length > MAX_PREVIEW_LENGTH ? '...' : '')
          : undefined,
      }

      // Add to beginning of array (newest first)
      const updated = [newBookmark, ...prev]

      // Limit the number of bookmarks
      if (updated.length > MAX_BOOKMARKS) {
        return updated.slice(0, MAX_BOOKMARKS)
      }

      return updated
    })
  }, [])

  const removeBookmark = useCallback((bookId: string, hadithId: number) => {
    setBookmarks((prev) =>
      prev.filter((bookmark) => !(bookmark.id === hadithId && bookmark.bookId === bookId)),
    )
  }, [])

  const updateBookmarkNotes = useCallback((bookId: string, hadithId: number, notes: string) => {
    setBookmarks((prev) =>
      prev.map((bookmark) =>
        bookmark.id === hadithId && bookmark.bookId === bookId
          ? { ...bookmark, notes: notes.trim() || undefined }
          : bookmark,
      ),
    )
  }, [])

  const importBookmarks = useCallback((importedBookmarks: unknown[]): ImportBookmarksResult => {
    // Pure merge: run once on the current list for the counts the caller shows,
    // and again inside the state updater (which React may call later or twice).
    const merge = (prev: BookmarkData[]) => {
      let duplicates = 0
      let invalid = 0
      const existingKeys = new Set(prev.map(bookmarkKey))
      const fresh: BookmarkData[] = []
      for (const entry of importedBookmarks) {
        const bookmark = sanitizeBookmark(entry)
        if (!bookmark) {
          invalid++
        } else if (existingKeys.has(bookmarkKey(bookmark))) {
          duplicates++
        } else {
          existingKeys.add(bookmarkKey(bookmark))
          fresh.push(bookmark)
        }
      }
      // Newest first by timestamp; when over the cap the oldest entries fall off,
      // whether they were imported or already saved.
      const merged = [...fresh, ...prev].sort((a, b) => b.timestamp - a.timestamp)
      const updated = merged.length > MAX_BOOKMARKS ? merged.slice(0, MAX_BOOKMARKS) : merged
      const kept = new Set(updated)
      return {
        updated,
        imported: fresh.filter((bookmark) => kept.has(bookmark)).length,
        duplicates,
        invalid,
        dropped: merged.length - updated.length,
      }
    }
    const { updated, ...result } = merge(bookmarksRef.current)
    // Keep the ref current right away so back-to-back imports see this one.
    bookmarksRef.current = updated
    setBookmarks((prev) => merge(prev).updated)
    return result
  }, [])

  // O(1) membership lookups — HadithCard checks this on every render and
  // bookmark lists can hold up to MAX_BOOKMARKS entries.
  const bookmarkKeys = useMemo(() => new Set(bookmarks.map(bookmarkKey)), [bookmarks])

  const isBookmarked = useCallback(
    (bookId: string, hadithId: number) => bookmarkKeys.has(`${bookId}::${hadithId}`),
    [bookmarkKeys],
  )

  const contextValue = useMemo(
    () => ({
      bookmarks,
      addBookmark,
      removeBookmark,
      updateBookmarkNotes,
      importBookmarks,
      isBookmarked,
      bookmarkCount: bookmarks.length,
      isHydrated,
    }),
    [
      bookmarks,
      addBookmark,
      removeBookmark,
      updateBookmarkNotes,
      importBookmarks,
      isBookmarked,
      isHydrated,
    ],
  )

  return <BookmarksContext.Provider value={contextValue}>{children}</BookmarksContext.Provider>
}

export function useBookmarks() {
  const context = useContext(BookmarksContext)
  if (!context) {
    throw new Error('useBookmarks must be used within a BookmarksProvider')
  }
  return context
}
