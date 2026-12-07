'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { selectChapterHadiths, thaqalaynApi, type Hadith } from '@/lib/api'
import { withBasePath } from '@/lib/assets'
import { getBookConfig } from '@/lib/books-config'
import { useChapter } from '@/lib/chapter-context'
import { recordChapterVisit } from '@/lib/reading-history'
import { usePageSearch } from '@/lib/search-context'
import { normalizeArabic } from '@/lib/search-utils'
import { useChapterNavigation } from '@/lib/use-chapter-navigation'
import { useDocumentTitle } from '@/lib/use-document-title'
import { useIncrementalList } from '@/lib/use-incremental-list'
import { pluralize } from '@/lib/utils'
import ChapterNavigation from '@/components/ChapterNavigation'
import GradingFilter, { classifyHadith } from '@/components/GradingFilter'
import HadithCard from '@/components/HadithCard'
import ScrollToTopButton from '@/components/ScrollToTopButton'
import { ReaderLoading, ReaderMessage } from '@/components/reader/ReaderStatus'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

type GradingBucket = 'sahih' | 'hasan' | 'daif' | 'other'

type ChapterState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'failed' }
  | { status: 'ready'; hadiths: Hadith[] }

const toState = (hadiths: Hadith[]): ChapterState =>
  hadiths.length ? { status: 'ready', hadiths } : { status: 'missing' }

export interface ChapterReaderProps {
  /** Runtime volume to read; null when the URL names no known book or volume. */
  volumeBookId: string | null
  /** Null when the URL's chapter segments are malformed. */
  categoryId: string | null
  chapterInCategoryId: number | null
  bookTitle: string
  /** Unprefixed library path of the book's page — the way back. */
  bookPath: string
  /** Unprefixed path that chapter URLs of this volume extend with `/<categoryId>/<chapterId>`. */
  chapterBasePath: string
}

/**
 * The chapter reading page shared by every book route. Pages only resolve
 * their URL params; loading, the grading filter, in-chapter search, chapter
 * navigation, reading history, the breadcrumb and the tab title live here.
 */
export default function ChapterReader({
  volumeBookId,
  categoryId,
  chapterInCategoryId,
  bookTitle,
  bookPath,
  chapterBasePath,
}: ChapterReaderProps) {
  const target =
    volumeBookId !== null && categoryId !== null && chapterInCategoryId !== null
      ? { volumeBookId, categoryId, chapterInCategoryId }
      : null
  const key = target
    ? `${target.volumeBookId}|${target.categoryId}|${target.chapterInCategoryId}`
    : null

  const { query: searchQuery } = usePageSearch({
    placeholder: 'Search this chapter…',
    resetKey: key,
  })

  // A volume already loaded in this session renders on the first frame — no
  // spinner flash between neighbouring chapters, and the browser can restore
  // the scroll position on Back because the content is already there.
  const cachedVolume = volumeBookId ? thaqalaynApi.peekBookHadiths(volumeBookId) : undefined
  const cachedChapter = useMemo(
    () =>
      cachedVolume && categoryId !== null && chapterInCategoryId !== null
        ? selectChapterHadiths(cachedVolume, categoryId, chapterInCategoryId)
        : null,
    [cachedVolume, categoryId, chapterInCategoryId],
  )

  const [fetched, setFetched] = useState<{ key: string; state: ChapterState } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!key || cachedChapter || !volumeBookId || categoryId === null) return
    if (chapterInCategoryId === null) return
    let cancelled = false
    thaqalaynApi.getBookHadiths(volumeBookId).then(
      (volume) => {
        if (cancelled) return
        setFetched({
          key,
          state: toState(selectChapterHadiths(volume, categoryId, chapterInCategoryId)),
        })
      },
      () => {
        if (!cancelled) setFetched({ key, state: { status: 'failed' } })
      },
    )
    return () => {
      cancelled = true
    }
  }, [key, cachedChapter, volumeBookId, categoryId, chapterInCategoryId, attempt])

  const state: ChapterState = !target
    ? { status: 'missing' }
    : fetched?.key === key
      ? fetched.state
      : cachedChapter
        ? toState(cachedChapter)
        : { status: 'loading' }

  if (state.status === 'loading') return <ReaderLoading label="Loading chapter…" />

  if (state.status !== 'ready' || !target) {
    const failed = state.status === 'failed'
    return (
      <ReaderMessage
        title={failed ? 'This chapter couldn’t be loaded' : 'Chapter not found'}
        description={
          failed
            ? 'Check your connection and try again.'
            : `This chapter doesn’t exist in ${bookTitle}. The link may be mistyped or out of date.`
        }
        backHref={bookPath}
        backLabel={`Back to ${bookTitle}`}
        onRetry={
          failed
            ? () => {
                setFetched(null)
                setAttempt((n) => n + 1)
              }
            : undefined
        }
      />
    )
  }

  return (
    <ChapterContent
      // A new chapter starts with fresh filters and a fresh incremental window.
      key={key}
      hadiths={state.hadiths}
      volumeBookId={target.volumeBookId}
      categoryId={target.categoryId}
      chapterInCategoryId={target.chapterInCategoryId}
      bookTitle={bookTitle}
      bookPath={bookPath}
      chapterBasePath={chapterBasePath}
      searchQuery={searchQuery}
    />
  )
}

function ChapterContent({
  hadiths,
  volumeBookId,
  categoryId,
  chapterInCategoryId,
  bookTitle,
  bookPath,
  chapterBasePath,
  searchQuery,
}: {
  hadiths: Hadith[]
  volumeBookId: string
  categoryId: string
  chapterInCategoryId: number
  bookTitle: string
  bookPath: string
  chapterBasePath: string
  searchQuery: string
}) {
  const { setChapterInfo } = useChapter()
  const [gradingFilter, setGradingFilter] = useState<Set<GradingBucket>>(() => new Set())
  const chapterNav = useChapterNavigation(volumeBookId, categoryId, chapterInCategoryId)

  const first = hadiths[0]
  const chapterTitle = first.chapter?.trim() || 'Untitled chapter'
  const categoryTitle = first.category?.trim() || ''
  const isMultiVolume = Boolean(getBookConfig(volumeBookId)?.hasMultipleVolumes)
  const volume = isMultiVolume && first.volume ? first.volume : null

  useDocumentTitle(`${chapterTitle} · ${bookTitle}`)

  useEffect(() => {
    setChapterInfo({ volumeId: volume, chapter: chapterTitle })
    recordChapterVisit({
      path: `${chapterBasePath}/${categoryId}/${chapterInCategoryId}`,
      bookTitle,
      chapter: chapterTitle,
    })
    return () => setChapterInfo(null)
  }, [
    setChapterInfo,
    volume,
    chapterTitle,
    chapterBasePath,
    categoryId,
    chapterInCategoryId,
    bookTitle,
  ])

  // Numbers stay the hadith's place in the whole chapter, even while the list
  // is narrowed by the grading filter or the search field.
  const chapterPositions = useMemo(
    () => new Map(hadiths.map((hadith, index) => [hadith, index + 1])),
    [hadiths],
  )

  // Normalised once per chapter rather than on every keystroke. Arabic goes
  // through the same normalisation as the global search and the highlighter,
  // so diacritics and hamza/alef/yeh variants don't block a match.
  const searchIndex = useMemo(
    () =>
      new Map(
        hadiths.map((hadith) => [
          hadith,
          {
            english: (hadith.englishText || hadith.thaqalaynMatn || '').toLowerCase(),
            arabic: normalizeArabic(hadith.arabicText || ''),
          },
        ]),
      ),
    [hadiths],
  )

  const trimmedQuery = searchQuery.trim()
  const filteredHadiths = useMemo(() => {
    let result = hadiths
    if (gradingFilter.size > 0) {
      result = result.filter((hadith) => {
        const bucket = classifyHadith(hadith)
        return bucket === 'all' || gradingFilter.has(bucket)
      })
    }
    if (!trimmedQuery) return result

    const english = trimmedQuery.toLowerCase()
    const arabic = normalizeArabic(trimmedQuery)
    return result.filter((hadith) => {
      const text = searchIndex.get(hadith)
      return Boolean(
        text && (text.english.includes(english) || (arabic && text.arabic.includes(arabic))),
      )
    })
  }, [hadiths, gradingFilter, trimmedQuery, searchIndex])

  // Long chapters render incrementally — mounting hundreds of cards at once
  // makes the initial paint and every reflow expensive.
  const { visibleItems, hasMore, remainingCount, sentinelRef, showAll } =
    useIncrementalList(filteredHadiths)

  return (
    <div>
      <div className="hadith-reading-container mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <header className="mb-6 rounded-lg border border-border bg-surface-1 p-5">
          <h1 className="text-xl font-bold text-foreground">{chapterTitle}</h1>
          {categoryTitle && categoryTitle !== chapterTitle && (
            <p className="mt-1 text-sm text-foreground-muted">{categoryTitle}</p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {volume !== null && <Badge variant="secondary">Volume {volume}</Badge>}
            <Badge variant="secondary">{pluralize(hadiths.length, 'hadith')}</Badge>
          </div>
        </header>

        <div className="mb-5 space-y-3 empty:hidden">
          <GradingFilter hadiths={hadiths} selected={gradingFilter} onChange={setGradingFilter} />
          {trimmedQuery && (
            <p className="text-xs text-foreground-muted" aria-live="polite">
              <span className="font-medium text-accent">{filteredHadiths.length}</span> of{' '}
              {hadiths.length} match &ldquo;{trimmedQuery}&rdquo;
            </p>
          )}
        </div>

        <div className="space-y-5">
          {visibleItems.map((hadith) => (
            <HadithCard
              key={hadith._id || hadith.id}
              hadith={hadith}
              position={chapterPositions.get(hadith)}
              positionLabel={`Hadith ${chapterPositions.get(hadith)} in this chapter`}
              highlightQuery={searchQuery}
            />
          ))}
        </div>

        {filteredHadiths.length === 0 && (
          <p className="py-10 text-center text-sm text-foreground-muted">
            No hadiths in this chapter match{' '}
            {trimmedQuery ? <>&ldquo;{trimmedQuery}&rdquo;</> : 'the selected gradings'}.
          </p>
        )}

        {hasMore && (
          <div ref={sentinelRef} className="flex justify-center py-6">
            <Button variant="outline" size="sm" onClick={showAll}>
              Show all ({remainingCount} more)
            </Button>
          </div>
        )}

        <div className="mt-10 space-y-6 border-t border-border pt-6">
          <ChapterNavigation
            prev={chapterNav.prev}
            next={chapterNav.next}
            buildHref={(catId, chId) => `${chapterBasePath}/${catId}/${chId}`}
          />
          <Button variant="outline" asChild>
            <Link href={withBasePath(bookPath)}>
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to {bookTitle}
            </Link>
          </Button>
        </div>
      </div>
      <ScrollToTopButton />
    </div>
  )
}
