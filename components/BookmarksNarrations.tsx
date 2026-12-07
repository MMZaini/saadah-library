'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useBookmarks, type BookmarkData } from '@/lib/bookmarks-context'
import { thaqalaynApi, Hadith } from '@/lib/api'
import { withBasePath } from '@/lib/assets'
import BookmarkCard from '@/components/BookmarkCard'
import BookmarkedHadithCard from '@/components/BookmarkedHadithCard'
import { containsArabic, normalizeArabic } from '@/lib/search-utils'
import { useIncrementalList } from '@/lib/use-incremental-list'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Bookmark, Search, Loader2, StickyNote, ChevronDown, Check } from 'lucide-react'

const bookmarkKey = (bookId: string | undefined, id: number) => `${bookId ?? ''}::${id}`

const FILTER_OPTIONS = [
  { value: 'both' as const, label: 'Both' },
  { value: 'hadith' as const, label: 'Hadith' },
  { value: 'notes' as const, label: 'Notes' },
]

// How many full hadiths to fetch at once when bookmarks are first resolved.
const FETCH_CONCURRENCY = 4

type SearchFilter = (typeof FILTER_OPTIONS)[number]['value']

/** Lower-cased / normalised text for one bookmark, built once per data change. */
interface SearchEntry {
  hadithText: string
  hadithArabic: string
  notesText: string
  notesArabic: string
}

const joinLower = (parts: Array<string | null | undefined>) =>
  parts.filter(Boolean).join('\n').toLowerCase()

function buildSearchEntry(bookmark: BookmarkData, hadith: Hadith | undefined): SearchEntry {
  return {
    hadithText: hadith
      ? joinLower([
          hadith.englishText,
          hadith.arabicText,
          hadith.category,
          hadith.chapter,
          hadith.book,
          hadith.author,
          hadith.translator,
          hadith.majlisiGrading,
          hadith.mohseniGrading,
          hadith.behbudiGrading,
        ])
      : joinLower([
          bookmark.preview,
          bookmark.arabicPreview,
          bookmark.category,
          bookmark.chapter,
          bookmark.book,
        ]),
    hadithArabic: normalizeArabic(hadith ? hadith.arabicText : bookmark.arabicPreview),
    notesText: (bookmark.notes ?? '').toLowerCase(),
    notesArabic: normalizeArabic(bookmark.notes),
  }
}

interface BookmarksNarrationsProps {
  searchQuery: string
  onClearSearch: () => void
}

export default function BookmarksNarrations({
  searchQuery,
  onClearSearch,
}: BookmarksNarrationsProps) {
  const { bookmarks, bookmarkCount } = useBookmarks()
  // Loaded full hadiths keyed by bookId::id. Kept across bookmark changes so
  // removing (or annotating) one bookmark doesn't refetch — and re-flash —
  // the whole list.
  const [hadithsByKey, setHadithsByKey] = useState<Record<string, Hadith>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchFilter, setSearchFilter] = useState<SearchFilter>('both')
  const [globalNotesVisible, setGlobalNotesVisible] = useState(false)

  // Identity of the bookmark set — notes edits and reorderings don't change it.
  const bookmarkIdentityKey = useMemo(
    () =>
      bookmarks
        .map((bookmark) => bookmarkKey(bookmark.bookId, bookmark.id))
        .sort()
        .join('|'),
    [bookmarks],
  )

  useEffect(() => {
    let cancelled = false

    const wanted = bookmarks.filter((bookmark) => Boolean(bookmark.bookId))
    const missing = wanted.filter(
      (bookmark) => !(bookmarkKey(bookmark.bookId, bookmark.id) in hadithsByKey),
    )

    // Legacy bookmarks without a bookId can't be located without scanning the
    // whole corpus; they render from their stored preview instead.
    const unresolvable = bookmarks.length - wanted.length

    if (missing.length === 0) {
      setLoading(false)
      setError(
        unresolvable > 0
          ? `${unresolvable} older bookmark(s) could not be matched to a book; showing saved previews.`
          : null,
      )
      return
    }

    const fetchMissing = async () => {
      setLoading(true)
      setError(null)

      // Small worker pool instead of firing every request at once (up to 1000
      // bookmarks would otherwise mean 1000 simultaneous fetches).
      const fetched: Array<readonly [string, Hadith] | null> = new Array(missing.length).fill(null)
      let nextIndex = 0
      const worker = async () => {
        while (!cancelled) {
          const index = nextIndex++
          if (index >= missing.length) return
          const bookmark = missing[index]
          try {
            const hadith = await thaqalaynApi.getSpecificHadith(bookmark.bookId, bookmark.id)
            fetched[index] = [bookmarkKey(bookmark.bookId, bookmark.id), hadith] as const
          } catch {
            fetched[index] = null
          }
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(FETCH_CONCURRENCY, missing.length) }, () => worker()),
      )

      if (cancelled) return

      const additions = fetched.filter(
        (entry): entry is readonly [string, Hadith] => entry !== null,
      )
      if (additions.length > 0) {
        setHadithsByKey((prev) => ({ ...prev, ...Object.fromEntries(additions) }))
      }

      const failed = missing.length - additions.length
      if (failed > 0) {
        setError(`Could not load ${failed} bookmark(s). They may no longer exist.`)
      } else if (unresolvable > 0) {
        setError(
          `${unresolvable} older bookmark(s) could not be matched to a book; showing saved previews.`,
        )
      }
      setLoading(false)
    }

    fetchMissing()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookmarkIdentityKey])

  const trimmedQuery = searchQuery.trim()
  const hasQuery = trimmedQuery.length > 0

  // Lower-cased / normalised text per bookmark, built once when the data changes
  // (and only while a search is active) instead of on every keystroke.
  const searchEntries = useMemo(
    () =>
      hasQuery
        ? bookmarks.map((bookmark) =>
            buildSearchEntry(bookmark, hadithsByKey[bookmarkKey(bookmark.bookId, bookmark.id)]),
          )
        : null,
    [hasQuery, bookmarks, hadithsByKey],
  )

  const filteredBookmarks = useMemo(() => {
    if (!searchEntries) return bookmarks
    // Arabic queries match diacritic-insensitively against normalised text.
    const arabic = containsArabic(trimmedQuery) ? normalizeArabic(trimmedQuery) : ''
    const query = trimmedQuery.toLowerCase()
    const matches = (text: string, normalised: string) =>
      arabic ? normalised.includes(arabic) : text.includes(query)

    return bookmarks.filter((_, index) => {
      const entry = searchEntries[index]
      const hadithMatch = matches(entry.hadithText, entry.hadithArabic)
      const notesMatch = matches(entry.notesText, entry.notesArabic)
      switch (searchFilter) {
        case 'hadith':
          return hadithMatch
        case 'notes':
          return notesMatch
        default:
          return hadithMatch || notesMatch
      }
    })
  }, [bookmarks, searchEntries, trimmedQuery, searchFilter])

  // Full hadith cards first, then saved-preview cards for bookmarks whose full
  // content isn't available (legacy entries without a bookId, or failed loads).
  const { orderedKeys, bookmarkByKey, fullCount } = useMemo(() => {
    const byKey = new Map<string, BookmarkData>()
    const full: string[] = []
    const previews: string[] = []
    for (const bookmark of filteredBookmarks) {
      const key = bookmarkKey(bookmark.bookId, bookmark.id)
      byKey.set(key, bookmark)
      ;(hadithsByKey[key] ? full : previews).push(key)
    }
    return {
      orderedKeys: [...full, ...previews],
      bookmarkByKey: byKey,
      fullCount: full.length,
    }
  }, [filteredBookmarks, hadithsByKey])

  // The incremental list resets its window whenever the array identity changes, so
  // hand it a key list that only changes when the keys themselves do — editing a
  // note (which replaces the bookmark objects) must not collapse a long list.
  const keySignature = orderedKeys.join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableKeys = useMemo(() => orderedKeys, [keySignature])
  const { visibleItems, hasMore, remainingCount, sentinelRef, showAll } =
    useIncrementalList(stableKeys)

  const currentFilterLabel = FILTER_OPTIONS.find((opt) => opt.value === searchFilter)?.label

  const fullVisible: Array<{ key: string; hadith: Hadith; bookmark: BookmarkData }> = []
  const previewVisible: Array<{ key: string; bookmark: BookmarkData }> = []
  for (const key of visibleItems) {
    const bookmark = bookmarkByKey.get(key)
    if (!bookmark) continue
    const hadith = hadithsByKey[key]
    if (hadith) fullVisible.push({ key, hadith, bookmark })
    else previewVisible.push({ key, bookmark })
  }

  if (bookmarkCount === 0) {
    return (
      <div className="py-16 text-center">
        <Bookmark className="mx-auto mb-3 h-12 w-12 text-foreground-faint" />
        <h2 className="mb-1 text-lg font-semibold text-foreground">No bookmarked narrations yet</h2>
        <p className="mb-5 text-sm text-foreground-muted">
          Start bookmarking your favorite hadiths to see them here.
        </p>
        <Button asChild>
          <Link href={withBasePath('/')}>Browse Hadiths</Link>
        </Button>
      </div>
    )
  }

  // Full-screen spinner only on the initial load; later fetches (e.g. an
  // import adding new bookmarks) keep the existing list on screen.
  if (loading && Object.keys(hadithsByKey).length === 0) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-foreground-muted" />
        <span className="ml-3 text-sm text-foreground-muted">Loading narrations…</span>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-foreground-muted">Search in:</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Search in: ${currentFilterLabel}`}
                className="group flex min-w-[130px] items-center justify-between rounded-lg border border-border bg-surface-1 px-3.5 py-2.5 text-sm text-foreground transition-colors hover:bg-surface-2"
              >
                <span>{currentFilterLabel}</span>
                <ChevronDown className="ml-2 h-3.5 w-3.5 text-foreground-muted transition-transform group-data-[state=open]:rotate-180" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="min-w-[var(--radix-dropdown-menu-trigger-width)] rounded-lg p-0"
            >
              {FILTER_OPTIONS.map((option) => (
                <DropdownMenuItem
                  key={option.value}
                  onSelect={() => setSearchFilter(option.value)}
                  className={cn(
                    'justify-between rounded-none px-3.5 py-2.5',
                    searchFilter === option.value &&
                      'bg-accent text-accent-foreground focus:bg-accent/90',
                  )}
                >
                  <span>{option.label}</span>
                  {searchFilter === option.value && <Check className="h-3.5 w-3.5" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <Button
          variant={globalNotesVisible ? 'default' : 'outline'}
          size="sm"
          onClick={() => setGlobalNotesVisible(!globalNotesVisible)}
        >
          <StickyNote className="mr-1.5 h-3.5 w-3.5" />
          {globalNotesVisible ? 'Hide All Notes' : 'Show All Notes'}
        </Button>
      </div>

      {/* Search results info */}
      {hasQuery && (
        <p className="text-xs text-foreground-muted">
          {filteredBookmarks.length === bookmarkCount
            ? `Showing all ${bookmarkCount} narrations`
            : `Found ${filteredBookmarks.length} of ${bookmarkCount} narrations`}
        </p>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {filteredBookmarks.length === 0 && hasQuery ? (
        <div className="py-16 text-center">
          <Search className="mx-auto mb-3 h-12 w-12 text-foreground-faint" />
          <h2 className="mb-1 text-lg font-semibold text-foreground">No results found</h2>
          <p className="mb-4 text-sm text-foreground-muted">
            No narrations match your search criteria.
          </p>
          <Button variant="ghost" onClick={onClearSearch}>
            Clear search
          </Button>
        </div>
      ) : (
        <>
          {/* Full hadith cards */}
          {fullVisible.length > 0 && (
            <div className="space-y-5">
              {fullVisible.map(({ key, hadith, bookmark }, idx) => (
                <BookmarkedHadithCard
                  key={key}
                  hadith={hadith}
                  bookmark={bookmark}
                  position={idx + 1}
                  showViewChapter={false}
                  globalNotesVisible={globalNotesVisible}
                />
              ))}
            </div>
          )}

          {/* Preview cards for bookmarks whose full content isn't available
              (legacy entries without a bookId, or failed loads) — previously a
              mixed list silently hid these. */}
          {previewVisible.length > 0 && (
            <div className={cn('space-y-4', fullCount > 0 && 'mt-6')}>
              <p className="text-xs text-foreground-muted">
                {fullCount > 0
                  ? 'Saved previews (full content unavailable for these):'
                  : 'Full content could not be loaded. Here are your bookmark previews:'}
              </p>
              {previewVisible.map(({ key, bookmark }) => (
                <BookmarkCard key={key} bookmark={bookmark} />
              ))}
            </div>
          )}

          {hasMore && (
            <div ref={sentinelRef} className="flex justify-center py-2">
              <Button variant="outline" size="sm" onClick={showAll}>
                Show all ({remainingCount} more)
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
