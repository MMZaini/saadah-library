'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { selectChapterHadiths, thaqalaynApi, type Hadith } from '@/lib/api'
import { withBasePath } from '@/lib/assets'
import { getBookConfig } from '@/lib/books-config'
import { useChapter } from '@/lib/chapter-context'
import { getChapterUrl } from '@/lib/hadith-urls'
import { usePageSearch } from '@/lib/search-context'
import { useDocumentTitle } from '@/lib/use-document-title'
import { hadithLocationLabel } from '@/lib/utils'
import HadithCard from '@/components/HadithCard'
import { ReaderLoading, ReaderMessage } from '@/components/reader/ReaderStatus'

type HadithState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'failed' }
  | { status: 'ready'; hadith: Hadith }

const toState = (hadith: Hadith | null | undefined): HadithState =>
  hadith ? { status: 'ready', hadith } : { status: 'missing' }

export interface HadithReaderProps {
  /**
   * Volumes to look in. One volume is an exact lookup; several (legacy links
   * without a volume) resolve to the lowest volume holding the id. Null when
   * the URL names no known book or volume.
   */
  volumeIds: readonly string[] | null
  /** Null when the URL's hadith id is malformed. */
  hadithId: number | null
  bookTitle: string
  /** Unprefixed library path of the book's page. */
  bookPath: string
}

/** The single-hadith page shared by every book route. */
export default function HadithReader({
  volumeIds,
  hadithId,
  bookTitle,
  bookPath,
}: HadithReaderProps) {
  const volumesKey = volumeIds?.length ? volumeIds.join(',') : null
  const key = volumesKey && hadithId !== null ? `${volumesKey}|${hadithId}` : null

  const { query } = usePageSearch({
    placeholder: 'Search within this hadith…',
    resetKey: key,
  })

  // A single, already-loaded volume answers on the first frame (see
  // thaqalaynApi.peekBookHadiths).
  const singleVolume = volumesKey && !volumesKey.includes(',') ? volumesKey : null
  const cachedVolume = singleVolume ? thaqalaynApi.peekBookHadiths(singleVolume) : undefined
  const cachedHadith = useMemo(
    () =>
      cachedVolume ? (cachedVolume.find((hadith) => hadith.id === hadithId) ?? null) : undefined,
    [cachedVolume, hadithId],
  )

  const [fetched, setFetched] = useState<{ key: string; state: HadithState } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!key || !volumesKey || hadithId === null || cachedHadith !== undefined) return
    let cancelled = false
    const ids = volumesKey.split(',')
    const lookup =
      ids.length === 1
        ? thaqalaynApi
            .getBookHadiths(ids[0])
            .then((hadiths) => hadiths.find((hadith) => hadith.id === hadithId) ?? null)
        : thaqalaynApi.findHadithAcrossBooks(ids, hadithId)
    lookup.then(
      (hadith) => {
        if (!cancelled) setFetched({ key, state: toState(hadith) })
      },
      () => {
        if (!cancelled) setFetched({ key, state: { status: 'failed' } })
      },
    )
    return () => {
      cancelled = true
    }
  }, [key, volumesKey, hadithId, cachedHadith, attempt])

  const state: HadithState = !key
    ? { status: 'missing' }
    : fetched?.key === key
      ? fetched.state
      : cachedHadith !== undefined
        ? toState(cachedHadith)
        : { status: 'loading' }

  if (state.status === 'loading') return <ReaderLoading label="Loading hadith…" />

  if (state.status !== 'ready') {
    const failed = state.status === 'failed'
    return (
      <ReaderMessage
        title={failed ? 'This hadith couldn’t be loaded' : 'Hadith not found'}
        description={
          failed
            ? 'Check your connection and try again.'
            : `There is no such hadith in ${bookTitle}. The link may be mistyped or out of date.`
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
    <HadithContent hadith={state.hadith} bookTitle={bookTitle} bookPath={bookPath} query={query} />
  )
}

function HadithContent({
  hadith,
  bookTitle,
  bookPath,
  query,
}: {
  hadith: Hadith
  bookTitle: string
  bookPath: string
  query: string
}) {
  const { setChapterInfo } = useChapter()
  const isMultiVolume = Boolean(getBookConfig(hadith.bookId)?.hasMultipleVolumes)
  const volume = isMultiVolume && hadith.volume ? hadith.volume : null

  useDocumentTitle(`${bookTitle} Hadith #${hadith.id}`)

  useEffect(() => {
    setChapterInfo({ volumeId: volume, chapter: hadith.chapter || '' })
    return () => setChapterInfo(null)
  }, [setChapterInfo, volume, hadith.chapter])

  // The hadith's volume is loaded by now (it was just found in it), so its
  // place in the chapter is known on the first frame.
  const position = useMemo(() => {
    const volumeHadiths = thaqalaynApi.peekBookHadiths(hadith.bookId)
    if (!volumeHadiths) return null
    const chapter = selectChapterHadiths(
      volumeHadiths,
      hadith.categoryId,
      hadith.chapterInCategoryId,
    )
    const index = chapter.findIndex((entry) => entry.id === hadith.id)
    return index === -1 ? null : { index: index + 1, total: chapter.length }
  }, [hadith])

  const hasChapter = Boolean(hadith.categoryId) && hadith.chapterInCategoryId != null
  const positionLabel = position
    ? `Hadith ${position.index} of ${position.total} in this chapter`
    : undefined

  return (
    <div className="hadith-reading-container mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link
        href={withBasePath(hasChapter ? getChapterUrl(hadith) : bookPath)}
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-foreground-muted transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {hasChapter ? 'Back to chapter' : `Back to ${bookTitle}`}
      </Link>

      <div className="mb-6 text-center">
        <h1 className="text-xl font-bold text-foreground">
          {bookTitle} Hadith #{hadith.id}
        </h1>
        <p className="mt-1 text-sm text-foreground-muted">{hadithLocationLabel(hadith)}</p>
        {position && (
          <p className="mt-0.5 text-xs text-foreground-faint">
            {positionLabel} · #{hadith.id} in {isMultiVolume ? 'volume' : 'book'} numbering
          </p>
        )}
      </div>

      <HadithCard
        hadith={hadith}
        showOpenInNewTab={false}
        highlightQuery={query}
        position={position?.index}
        positionLabel={positionLabel}
      />
    </div>
  )
}
