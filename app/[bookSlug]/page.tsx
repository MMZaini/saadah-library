'use client'

import { useState, useEffect, useMemo, lazy, Suspense } from 'react'
import { useParams } from 'next/navigation'
import { thaqalaynApi, BookInfo } from '@/lib/api'
import { getBookConfig, getBookIdFromUrlSlug, type BookConfig } from '@/lib/books-config'
import { getBookForBookId } from '@/lib/books'
import SearchInterface from '@/components/SearchInterface'
import { isSearchableQuery, useServerSearch } from '@/lib/use-server-search'
import { useBookBrowseState, type ExploreView } from '@/lib/use-book-browse-state'
import { useDocumentTitle } from '@/lib/use-document-title'
import { cn } from '@/lib/utils'
import { withBasePath } from '@/lib/assets'
import { getPdfUrlForVolume } from '@/lib/book-pdfs'
import { Badge } from '@/components/ui/badge'
import { ReaderMessage } from '@/components/reader/ReaderStatus'
import { Loader2 } from 'lucide-react'

const GenericBookBrowser = lazy(() => import('@/components/GenericBookBrowser'))
const GenericVolumeExplorer = lazy(() => import('@/components/GenericVolumeExplorer'))
const VolumeStructure = lazy(() => import('@/components/VolumeStructure'))

interface BookPageState {
  bookInfo: BookInfo | null
  loading: boolean
  error: string | null
}

// Labels describe what the reader sees: a chapter grid, a two-pane tree
// browser, and a random-hadith picker.
const VIEW_MODES: { key: ExploreView; label: string; short: string }[] = [
  { key: 'structure', label: 'Chapters', short: 'Chapters' },
  { key: 'chapters', label: 'Tree View', short: 'Tree' },
  { key: 'explorer', label: 'Random Hadith', short: 'Random' },
]

const exploreFallback = (
  <div className="flex items-center justify-center py-12">
    <Loader2 className="h-6 w-6 animate-spin text-foreground-muted" />
  </div>
)

/** Header metadata from the static book list, for a book books.json lacks. */
function staticBookInfo(bookId: string, config: BookConfig | null): BookInfo | null {
  if (!config) return null
  const book = getBookForBookId(bookId)
  return {
    bookId,
    BookName: config.englishName,
    author: book?.author || '',
    idRangeMin: 0,
    idRangeMax: 0,
    bookDescription: book?.description || '',
    bookCover: book?.image || '',
    englishName: '',
    translator: '',
    volume: config.volumeCount ?? config.volumes?.length ?? 1,
  }
}

export default function BookPage() {
  const params = useParams()
  const urlSlug = (params?.bookSlug as string | undefined) ?? ''
  const bookId = getBookIdFromUrlSlug(urlSlug)
  // Shared, stable config objects (see getBookConfig).
  const bookConfig = getBookConfig(bookId)

  const [state, setState] = useState<BookPageState>({
    bookInfo: null,
    loading: true,
    error: null,
  })

  // The book's volume ids (just [bookId] for a single-volume book).
  const volumeIds = useMemo(
    () => (bookConfig?.volumes?.length ? bookConfig.volumes : [bookId]),
    [bookConfig, bookId],
  )
  // The explorer needs a config even for a book the config layer doesn't know.
  const explorerConfig = useMemo<BookConfig>(
    () =>
      bookConfig ?? {
        bookId,
        englishName: bookId,
        baseName: bookId,
        volumes: [bookId],
        hasMultipleVolumes: false,
      },
    [bookConfig, bookId],
  )

  const bookParam = useMemo(() => volumeIds.join(','), [volumeIds])
  // Canonical display name: exact-id config lookup, disambiguated where two
  // works share a title ("Al-Amālī (Mufīd)" / "Al-Amālī (Ṣaduq)").
  const bookName = bookConfig?.englishName || state.bookInfo?.BookName || bookId
  const searchTitle = bookConfig?.englishName || urlSlug.replace(/-/g, ' ') || 'book'
  // A known book is titled at once; anything else only once it has loaded.
  useDocumentTitle(bookConfig?.englishName || (state.bookInfo ? bookName : null))

  const {
    query,
    results,
    totalMatches,
    truncated,
    error: searchError,
    isSearching,
    filtersOpen,
    setFiltersOpen,
    setFilterCriteria,
    clear,
  } = useServerSearch({
    placeholder: `Search ${searchTitle}…`,
    bookParam,
    resetKey: urlSlug,
  })

  const exploreVisible = !isSearchableQuery(query) && !filtersOpen
  const browseKey = `/${urlSlug.toLowerCase()}`
  const browse = useBookBrowseState({
    storageKey: browseKey,
    volumes: volumeIds,
    defaultVolume: volumeIds[0],
    exploreVisible,
  })

  useEffect(() => {
    // Ignore a response for a previous book ([bookSlug] can be reused across books).
    let cancelled = false
    setState((prev) =>
      prev.loading && !prev.bookInfo && !prev.error
        ? prev
        : { bookInfo: null, loading: true, error: null },
    )

    thaqalaynApi
      .getAllBooks()
      .then((allBooks) => allBooks.find((book) => book.bookId === bookId) ?? null)
      .catch(() => null)
      .then((found) => {
        if (cancelled) return
        const bookInfo = found ?? staticBookInfo(bookId, getBookConfig(bookId))
        setState(
          bookInfo
            ? { bookInfo, loading: false, error: null }
            : { bookInfo: null, loading: false, error: 'Book not found' },
        )
      })

    return () => {
      cancelled = true
    }
  }, [bookId])

  if (state.loading) {
    return (
      <div>
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-foreground-muted" />
        </div>
      </div>
    )
  }

  if (state.error || !state.bookInfo) {
    return (
      <ReaderMessage
        title="Book not found"
        description="This book doesn’t exist in the library. The link may be mistyped or out of date."
        backHref="/"
        backLabel="Back to the library"
      />
    )
  }

  const { bookInfo } = state
  const coverSrc = bookInfo.bookCover || getBookForBookId(bookId)?.image
  const selectedPdfUrl = getPdfUrlForVolume(bookId, browse.volume)
  // The dataset's englishName is a translated subtitle ("The Dictations").
  const subtitle =
    bookInfo.englishName && bookInfo.englishName !== bookName ? bookInfo.englishName : null
  const volumeCount = bookConfig?.volumeCount ?? (bookConfig?.volumes?.length || 1)

  return (
    <div>
      {/* Book header */}
      <section className="mx-auto mt-6 max-w-5xl px-4 sm:px-6">
        <div className="rounded-lg border border-border bg-surface-1 p-5 sm:p-6">
          <div className="flex items-start gap-5">
            {coverSrc &&
              (selectedPdfUrl ? (
                <a
                  href={selectedPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${bookName} PDF`}
                  className="hidden w-32 shrink-0 rounded md:block"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={withBasePath(coverSrc)}
                    alt={bookName}
                    width={128}
                    height={180}
                    className="w-full rounded object-cover transition-opacity hover:opacity-90"
                  />
                </a>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={withBasePath(coverSrc)}
                  alt={bookName}
                  width={128}
                  height={180}
                  className="hidden w-32 shrink-0 rounded object-cover md:block"
                />
              ))}
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-bold text-foreground sm:text-3xl">{bookName}</h1>
              {subtitle && <p className="mt-1 text-sm text-foreground-muted">{subtitle}</p>}
              {bookInfo.author && (
                <p className="mt-1 text-sm text-foreground-muted">{bookInfo.author}</p>
              )}
              {bookInfo.bookDescription && (
                <p className="mt-3 text-sm leading-relaxed text-foreground-muted">
                  {bookInfo.bookDescription}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge variant="secondary">
                  {volumeCount} {volumeCount > 1 ? 'Volumes' : 'Volume'}
                </Badge>
                {bookConfig?.bookId === 'Man-La-Yahduruh-al-Faqih' && (
                  <Badge variant="secondary">Four Major Books</Badge>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Search results */}
      <SearchInterface
        searchQuery={query}
        searchResults={results}
        isSearching={isSearching}
        onClearSearch={clear}
        searchContext={bookId}
        searchError={searchError}
        filtersOpen={filtersOpen}
        onFiltersOpenChange={setFiltersOpen}
        onFilterCriteriaChange={setFilterCriteria}
        totalMatches={totalMatches}
        truncated={truncated}
      />

      {/* Volume Explorer / Chapter Tree */}
      {exploreVisible && (
        <section className="mx-auto mt-6 max-w-5xl px-4 pb-12 sm:px-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-foreground">Explore</h2>
            <div className="flex rounded-md border border-border bg-surface-1 p-0.5">
              {VIEW_MODES.map((mode) => {
                const active = browse.ready && browse.view === mode.key
                return (
                  <button
                    type="button"
                    key={mode.key}
                    onClick={() => browse.setView(mode.key)}
                    aria-pressed={active}
                    className={cn(
                      'rounded-[5px] px-3 py-1.5 text-xs font-medium transition-colors',
                      active
                        ? 'bg-accent text-accent-foreground'
                        : 'text-foreground-muted hover:text-foreground',
                    )}
                  >
                    <span className="sm:hidden">{mode.short}</span>
                    <span className="hidden sm:inline">{mode.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* The saved view/volume is restored after mount; rendering a view
              before that would load (and show) the wrong volume first. */}
          {!browse.ready ? (
            exploreFallback
          ) : (
            <Suspense fallback={exploreFallback}>
              {browse.view === 'structure' ? (
                <VolumeStructure
                  bookId={bookId}
                  bookName={bookName}
                  volumes={volumeIds}
                  baseRoute={`/${urlSlug}`}
                  selectedVolume={browse.volume}
                  onSelectedVolumeChange={browse.setVolume}
                  persistKey={browseKey}
                  restoringScroll={browse.restoringScroll}
                  onReady={browse.onContentReady}
                />
              ) : browse.view === 'chapters' ? (
                <GenericBookBrowser
                  bookId={bookId}
                  bookConfig={bookConfig}
                  selectedVolume={browse.volume}
                  onSelectedVolumeChange={browse.setVolume}
                  persistKey={browseKey}
                />
              ) : (
                <GenericVolumeExplorer
                  bookConfig={explorerConfig}
                  selectedVolume={browse.volume}
                  onSelectedVolumeChange={browse.setVolume}
                />
              )}
            </Suspense>
          )}
        </section>
      )}
    </div>
  )
}
